# Confederacy of Concordia — GitHub Pages Website

A responsive static government website using the official Concordian/CIS flag.

## Public pages

- `index.html` — national home page
- `government.html` — government institutions
- `presidency.html` — official public profile of President Mutant
- `history.html` — CIS → NCN → Confederacy of Concordia history
- `citizenship.html` — citizenship information
- `news.html` — official notices
- `contact.html` — email-based contact form

## CIS secure portal

- `cis-login.html` — CIS authentication page
- `lantern-5.html` — encrypted Lantern Five archive shell
- `lantern-auth.js` — browser authentication and decryption
- `lantern-config.js` — encrypted archive payload and cryptographic settings

### Credentials

The operator ID and access phrase are supplied separately from the repository. Do not add the access phrase to any public GitHub file, commit message, issue, or Pages content.

### Important GitHub Pages security limitation

GitHub Pages has no server-side login system. The encrypted archive prevents casual source viewing and requires the access phrase to decrypt, but a determined attacker can download the encrypted files and attempt password guessing. Do not place real-world private, financial, or personally identifying information in this static site.

To change the password properly, regenerate `lantern-config.js` with a new encrypted payload. Merely editing the displayed login page will not change the encryption key.

## Publish on GitHub Pages

1. Create a new GitHub repository, such as `concordia-government`.
2. Upload every file and folder from this package to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select `main` and `/ (root)`, then save.

## Government email

Replace `government@example.com` inside `script.js` and `contact.html` with the official government email.
