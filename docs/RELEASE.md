# Releasing the plugin to Figma Community (step 10)

Everything here except the build is done by the owner in the Figma desktop app, signed in to the account that will publish: the BugBittle account (BugBittle Private Limited, bugbittle.com), decided 20 Dec 2026. Create the development plugin from that same account, so the plugin and its id belong to it. Requirements are from Figma's help article "Publish plugins to the Figma Community" (read 20 Dec 2026).

## 1. Before you start

- [ ] Try Quick send, Generate, Make sizes and Sync in the Figma desktop app against the live web app (the owner checks in `PROGRESS.md`, "Step 9 details").
- [ ] Turn on two-step sign-in (2FA) on the Figma account that publishes. Figma requires it to publish or update a plugin.
- [ ] Publish from the Figma desktop app (macOS or Windows). Plugins submitted from the browser can't be published.

## 2. Get the plugin id

1. In Figma desktop, create a new development plugin named **AppCrest** (Plugins > Development).
2. Figma gives it a `manifest.json` with an `"id"`. Copy only that value: it is `PLUGIN_ID`. Keep using this repo's code, not the generated files.

## 3. Release build

```
PLUGIN_ID=<id from step 2> API_ORIGIN=https://<project-ref>.supabase.co npm run build:prod
```

- `WEB_ORIGIN` defaults to `https://appcrest.bugbittle.com` for release builds (confirmed by the owner on 20 Dec 2026). Set it only to build against another address.
- `API_ORIGIN` is the origin of the `api` Edge Function, the same project the web app uses. It is not a secret.
- The build writes `release/manifest.json` and `release/dist/code.js`. In Figma desktop, use Plugins > Development > Import plugin from manifest and pick `release/manifest.json`.
- The release manifest lists only those two origins under `allowedDomains`, so the Community listing shows **Restricted** network access.

## 4. Listing

| Field | Text |
|---|---|
| Name | AppCrest |
| Tagline | Send store screenshots from Figma to App Store and Google Play drafts, for every language. |
| Category | Design tools |
| Support contact | support@bugbittle.com |

Description:

> Design your App Store and Google Play screenshots in Figma, then send them to AppCrest as drafts for every language in one step.
>
> - **Quick send:** select frames, pick the device sizes and languages, and send. Each frame lands in its store slot as a draft.
> - **Generate:** builds a page with a section per language, every frame at the exact store size.
> - **Make sizes:** copies a finished design to the store sizes you are still missing.
> - **Sync:** checks your frames and re-sends only the screenshots that changed.
>
> Nothing goes to a store from Figma. You review every draft in AppCrest and push when you are ready.
>
> You need an AppCrest account. The plugin connects with a one-time code that you approve in AppCrest, and you can disconnect it any time in AppCrest's Settings.

## 5. Images

- [ ] Icon, 128 × 128 px: the AppCrest mark.
- [ ] Thumbnail, 1920 × 1080 px.
- [ ] Up to nine carousel images or videos (optional): one each for Quick send, Generate, Make sizes and Sync.

## 6. Submit

- [ ] Data security form (optional): Figma reviews the answers, which can take up to two weeks.
- [ ] Publish as the BugBittle team rather than a personal profile, so the listing shows the company, and submit. The plugin shows "In review" until Figma approves it. Review time varies.
