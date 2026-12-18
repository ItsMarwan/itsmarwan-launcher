# Security policy

## Report a vulnerability privately

Open a private ticket in the [ItsMarwan Help Center](https://itsmarwan.xyz/help-center). Use the subject **Launcher security report**. Please avoid public issues, discussions and pull requests with details of an unresolved vulnerability.

Include the launcher version or commit, Windows version, how you installed the app, the steps you took, what happened and the possible impact. Say whether you used an official build or a modified client. If possible, reproduce the issue with a test account and a disposable project you own.

Remove pairing codes, session tokens, signed URLs, keys, account identifiers and personal paths from evidence. Do not attach raw logs, caches, project folders or paid assets. If you encounter someone else's data, stop testing and report where you encountered it without copying it.

## Supported builds

Security fixes target the latest official Windows x64 release. Reports about older versions are welcome. Include whether the issue also occurs on the current release if you can check safely. For a third-party build, also contact its distributor.

## If you suspect account access

1. Open the official website from a trusted device and disconnect the launcher under **Account > Connections**.
2. Stop using the suspect build. Report the incident through the Help Center.
3. Before reconnecting, use a trusted installation from the [official launcher page](https://itsmarwan.xyz/launcher).

Revoking a session cannot recall files already saved or installed.

## What the launcher protects

- **Pairing.** Only enter a code shown by your own launcher after starting sign-in yourself. Never approve a code sent by someone else.
- **Session storage.** Windows DPAPI protects the stored session for your Windows user. It cannot protect against malicious software running as that user.
- **Downloads.** The client stores encrypted cache files and requests online authorization for each export or installation. Saved ZIPs and installed project files are readable. Protect them and your backups accordingly.
- **Project access.** Link only project folders you trust. Back up an island before installing assets into it.

## For contributors

Treat the desktop client as untrusted when designing access controls. The service must authorize access independently of the UI. The verification key in `src` is public. The test grant and encrypted sample are synthetic fixtures.

Keep signing secrets, production credentials, real user profiles and private service files outside this repository. Use the fixture tests for local work. Review staged files before sharing changes and distribute a reviewed Git export instead of the working folder.
