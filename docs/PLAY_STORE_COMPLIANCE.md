# Google Play compliance checklist (latest rules, checked 2026-12-08) + Qatar standards

| Rule | Status in this build | What you still do in Play Console |
|---|---|---|
| **Target API level**: new apps and updates must target Android 16 (API 36) since 31 Aug 2026 | Expo SDK 58 / RN 0.88 targets **API 36** | Nothing |
| **Version** | `version 1.0.0`, `versionCode 1` in `apps/mobile/app.json` | Bump both for every upload |
| **App bundle + signing** | EAS `production` builds `.aab` | Enrol in Play App Signing (default) |
| **Location: prominent disclosure** before the permission dialog | `location` screen explains what, why, when, and offers "Choose my area instead" | Screenshots of this screen in the Location declaration |
| **No background location**; trip tracking only after the user taps Start trip | `ACCESS_BACKGROUND_LOCATION` is **blocked**; Android foreground service type *location* with a visible notification; stops on End trip | Foreground service declaration: type *location*, use case "user-initiated trip navigation / check-in", short video of Start trip → notification → End trip |
| **Precise location policy (Oct 2026)**: one-time precise use should use the new location button; persistent precise use needs a Play Developer Declaration | Discovery uses approximate location; precise only during user-started trips | Submit the **persistent precise location declaration** for trip mode (auto "Covered" within 150 m needs precise). Before targeting Android 17, add the location button for one-time uses |
| **User Data policy: third-party AI (July 2026)** | AI consent screen before the first chat or voice message; setting to turn Wayla off; privacy policy names Google Gemini | Declare in Data safety (see DATA_SAFETY.md) |
| **AI-generated content policy**: users can report offensive or wrong AI output | Flag button on every Wayla reply → `content_reports` → admin Reports tab; safety filters on; "AI reply · can make mistakes" label; AI illustrations labelled | In the questionnaire, answer that the app generates AI content and has in-app reporting |
| **Account deletion** (in app + web link) | Me → Delete my account (deletes everything via cascade); web page `docs/delete-account.md` | Add the delete URL in Data safety |
| **Privacy policy** | `docs/PRIVACY_POLICY.md`, hosted with GitHub Pages | Add URL in Store listing and App content. **Add your support email** in the policy before publishing |
| **Data safety form** | Answers prepared in DATA_SAFETY.md | Copy answers |
| **Content rating** (unrated apps are not compliant) | | Fill the IARC questionnaire (expect Everyone / 3+; no gambling, no violence; UGC limited to reports) |
| **Notifications permission** (Android 13+) | Asked only when you turn on trips, fare alerts or Weekend Drop; channels for trip / alerts / offers | Nothing |
| **Marketing pushes** | Weekend Drop is opt-in, max 2 offer pushes a week, easy to turn off | Nothing |
| **Microphone** | Used only while the mic button is held on; audio not stored | Declare "Audio: voice or sound recordings → App functionality, not stored" |
| **Financial / travel booking** | App does not sell tickets or take payments; partner links open the partner's site | Mark affiliate links honestly in the listing ("prices from our travel partner") |
| **App access for reviewers** | Anonymous sign-in, no login needed | Say "No special access required" |
| **Unused permissions** | Contacts, call log, storage, overlay are blocked in the manifest | Nothing |
| **Register the app / developer verification** | | Keep the developer account verified |

## Qatar standards
- **PDPPL (Law No. 13 of 2016)**: consent for AI processing and location, purpose stated, data minimisation (chat 90 days, trip coordinates cleared after 30 days), rights to access (Download my data) and erase (Delete my account), security (database not exposed to the internet, every API route checks the signed-in user, scrypt-hashed passwords, rotating login tokens, secrets only on the server, HTTPS only). Note where the VPS is located (country) in the privacy policy, since PDPPL covers sending personal data abroad. Keep a record of processing and a breach-notification plan before launch.
- **Arabic and RTL**: Arabic UI strings and RTL layout switch; Places and Gemini answers in Arabic when the app is in Arabic.
- **Local culture**: Wayla avoids alcohol-centred suggestions unless asked, reminds about modest dress for mosques and souqs, knows Friday prayer closures and Ramadan hours.
- **Currency and time**: QAR everywhere, Asia/Qatar time (UTC+3), weekend Friday–Saturday.
- **Emergency**: Wayla points to 999 for emergencies.
