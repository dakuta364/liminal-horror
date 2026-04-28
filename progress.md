Original prompt: Удали сплит и онлайн режим

2026-04-19
- Removed multiplayer UI, network flow, and mobile controller assets.
- Simplified runtime back to pure singleplayer: local menu start, local kills, local win flow.
- Simplified server/package setup to a plain local Express static server.
- TODO: run a browser smoke test after install/start to verify menu -> gameplay -> death/win flow.
