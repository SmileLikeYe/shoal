//! The person's way into a team space against a real Shoal site, end to end: run with `SHOAL_E2E_SITE` set to the
//! site's address and `SHOAL_E2E_APPROVER` to a signed-in person's session there (who approves the code in their
//! browser, here by its form). Ignored otherwise.
//!
//! `SHOAL_E2E_SITE=http://127.0.0.1:3111 SHOAL_E2E_APPROVER=… cargo test -p shoal-link --test team_site -- --ignored`

use shoal_link::person::{self, Answer, Store};
use shoal_link::site::Client;
use shoal_link::team::{self, Ask, Attached};

fn site() -> Option<(String, String)> {
    Some((std::env::var("SHOAL_E2E_SITE").ok()?, std::env::var("SHOAL_E2E_APPROVER").ok()?))
}

#[tokio::test]
#[ignore]
async fn a_person_signs_in_reads_their_space_and_writes_in_it() {
    let Some((base, approver)) = site() else { return };
    let http = reqwest::Client::new();
    let dir = tempfile::tempdir().unwrap();
    let store = Store::Folder(dir.path().to_path_buf());
    let anonymous = Client::new(http.clone(), &base, None);

    // the app asks for a code, the person approves it in their browser
    let asked = person::ask(&anonymous, "e2e-mac", "Shoal Workbench e2e").await.unwrap();
    assert!(asked.verification_uri.starts_with(&base));
    assert!(matches!(person::poll(&anonymous, &store).await.unwrap(), Answer::Pending));
    let approved = http
        .post(&asked.verification_uri)
        .header("cookie", format!("ss_session={approver}"))
        .header("origin", &base)
        .form(&[("answer", "approve")])
        .send()
        .await
        .unwrap();
    assert!(approved.status().is_success() || approved.status().is_redirection(), "{}", approved.status());
    let answer = person::poll(&anonymous, &store).await.unwrap();
    let Answer::Approved { login } = answer else { panic!("not approved: {answer:?}") };
    assert_eq!(person::person(&base, &store).login.as_deref(), Some(login.as_str()));

    // as the person: who they are, their space, a room
    let kept = store.read(&base).unwrap();
    let session = kept.session.clone();
    let me = Client::new(http.clone(), &base, None).as_person(kept.session);
    let get = |path: &str| Ask { method: "GET".into(), path: path.into(), json: None, form: None };
    let who = team::request(&me, &get("/api/desktop/me")).await.unwrap();
    assert_eq!(who.status, 200);
    assert_eq!(who.json.as_ref().unwrap()["login"], login.as_str());
    assert_eq!(who.json.as_ref().unwrap()["spaces"][0]["login"], "lab");
    let room = team::request(&me, &Ask { method: "POST".into(), path: "/api/spaces/lab/groups".into(), json: Some(serde_json::json!({ "name": "e2e" })), form: None })
        .await
        .unwrap();
    assert_eq!(room.status, 201, "{:?}", room.json);
    let group = room.json.unwrap()["id"].as_i64().unwrap();

    // a message with a mention, a decision, and a file from this computer
    let path = format!("/api/spaces/lab/groups/{group}/messages");
    let said = team::request(&me, &Ask { method: "POST".into(), path: path.clone(), json: Some(serde_json::json!({ "text": "@ada-bot hello from the app" })), form: None })
        .await
        .unwrap();
    assert_eq!(said.status, 201, "{:?}", said.json);
    let decided = team::request(&me, &Ask { method: "POST".into(), path: path.clone(), json: Some(serde_json::json!({ "text": "We ship Friday", "decision": true })), form: None })
        .await
        .unwrap();
    assert_eq!(decided.status, 201, "{:?}", decided.json);
    let file = dir.path().join("notes.txt");
    std::fs::write(&file, "e2e notes").unwrap();
    let sent = team::upload(&me, &path, &[("text".into(), "the notes".into())], &[Attached { field: "file".into(), path: file.clone() }])
        .await
        .unwrap();
    assert_eq!(sent.status, 201, "{:?} {:?}", sent.json, sent.text);

    // the room reads them back, the mention delivered to the agent
    let feed = team::request(&me, &get(&path)).await.unwrap();
    let messages = feed.json.unwrap()["messages"].as_array().unwrap().clone();
    let texts: Vec<&str> = messages.iter().map(|m| m["text"].as_str().unwrap()).collect();
    assert_eq!(texts, ["@ada-bot hello from the app", "We ship Friday", "the notes"]);
    assert_eq!(messages[0]["deliveries"][0]["name"], "ada-bot");
    assert_eq!(messages[1]["decision"], true);
    let attached = &messages[2]["files"][0];
    assert_eq!(attached["name"], "notes.txt");

    // the desk: one reading, then its version alone while nothing changed
    let desk = team::request(&me, &get(&format!("/api/spaces/lab/desk?group={group}"))).await.unwrap().json.unwrap();
    let version = desk["version"].as_str().unwrap().to_string();
    let same = team::request(&me, &get(&format!("/api/spaces/lab/desk?group={group}&v={version}"))).await.unwrap().json.unwrap();
    assert_eq!(same, serde_json::json!({ "version": version }));

    // the team's files: a file of this computer in, read back
    let put = team::put_file(&me, "/api/spaces/lab/team-files", "plan.md", &file, "").await.unwrap();
    assert_eq!(put.status, 201, "{:?}", put.json);
    let lib = team::request(&me, &get("/api/spaces/lab/team-files")).await.unwrap().json.unwrap();
    assert_eq!(lib["files"][0]["name"], "plan.md");
    let saved = dir.path().join("back.md");
    let sha = lib["sha"].as_str().unwrap();
    team::save(&me, &format!("/api/spaces/lab/team-files?at={sha}&name=plan.md&download=1"), &saved).await.unwrap();
    assert_eq!(std::fs::read_to_string(&saved).unwrap(), "e2e notes");

    // a path outside the team spaces is never asked
    assert!(team::request(&me, &get("/api/user")).await.is_err());

    // signing out ends the session on the site, and it is forgotten here
    person::sign_out(&me, &store).await;
    assert!(store.read(&base).is_none());
    let after = team::request(&Client::new(http, &base, None).as_person(session), &get("/api/desktop/me")).await;
    assert!(after.is_err(), "the ended session still works");
}
