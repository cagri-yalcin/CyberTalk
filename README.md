# CyberTalk

**A real-time messaging app with accounts, usernames and rules that decide who may read what.**

Built with React and Firebase. Under active development.

[Türkçe özet](#türkçe-özet)

![A chat in CyberTalk](docs/chat.png)

<sub>The real interface with invented people and messages.</sub>

## What it does

| Area | Features |
|---|---|
| Accounts | Sign in with Google or with e-mail and password, reset a password, unique usernames, a profile with photo and "about" text |
| Messaging | One-to-one chats in real time: text, emoji, GIFs, photos and documents; reply, forward, copy, react |
| Changing your mind | Edit a message, delete it for yourself or for everyone |
| Knowing where you stand | Online / offline, sent, delivered and read |
| Chat list | Pin, mute and archive a chat, or remove it for yourself; find people by `@username` |

Not there yet: notifications, an admin panel, moderation, voice and video calls.

## How access is controlled

A web client can be changed by whoever runs it, so the checks that count are not in the React code but in
[`firestore.rules`](firestore.rules), on the server side of Firestore:

- Nobody reads anything without signing in.
- A profile can be changed only by its owner, and nobody can give themselves the `admin` role.
- An e-mail address cannot be written into a profile, because every signed-in user can read profiles.
- Nobody can show the username of somebody else.
- Only the two users of a conversation can read its messages, and neither of them can let a third person in.
- Pinning, muting, archiving and removing a chat work only for yourself.
- Only the sender can edit a message or delete it for everyone.
- Read receipts and reactions can be written only under your own user id.

Each of these is a test in [`rules-tests/`](rules-tests), 26 in all, run against the real rules in the Firestore emulator
on every push. The first run, against the rules as they were before, failed 10 of them: a participant could add a third person
who could then read the whole chat, and a first sign-in with Google was refused.

```bash
cd rules-tests && npm ci && npm test   # needs Java 25
```

The Realtime Database holds only online / offline; its rules are in [`database.rules.json`](database.rules.json) and have no
tests yet: signed-in users read, and everybody writes only their own status.

Messages are protected by these rules and by TLS on the way. They are **not** end-to-end encrypted: whoever
administers the Firebase project can read them.

## Data

```text
users/{uid}                        profile
usernames/{username}               keeps usernames unique
conversations/{conversationId}     participants, last message, pinned / muted / archived
messages/{messageId}               text or attachment, edits, reactions, receipts
```

Photos and documents are stored in Cloudinary, presence in the Firebase Realtime Database.

## Run it

```bash
git clone https://github.com/cagri-yalcin/CyberTalk.git
cd CyberTalk
npm ci
npm start
```

The app connects to the Firebase project in `src/services/firebase.js`. To use your own, put your web configuration
there, enable the Google and e-mail sign-in methods, and deploy the rules with `firebase deploy --only firestore:rules,database`.

## Structure

```text
src/
├── components/     Auth, Chat, Layout, Profile, Users
├── services/       Firebase, chat, uploads
└── styles/
firestore.rules     who may read and write what
database.rules.json who may see and set online / offline
rules-tests/        tests for them, in the Firestore emulator
functions/          Cloud Functions (from the starting project, not adapted yet)
```

## Where it comes from

CyberTalk started from [React Firebase Chatroom](https://github.com/bartuserttas/react-firebase-chatroom), a public chat
room for learning. The interface, the accounts, the data model and the security rules were written again for CyberTalk; see
[ORIGIN.md](ORIGIN.md).

## Türkçe özet

CyberTalk, React ve Firebase ile yazılmış gerçek zamanlı bir mesajlaşma uygulaması: Google ya da e-posta ile giriş, benzersiz
kullanıcı adı, birebir sohbet, fotoğraf ve belge gönderme, mesaj düzenleme ve silme, tepki, okundu ve teslim edildi bilgisi.
Kimin neyi okuyabileceğini `firestore.rules` sunucu tarafında belirler. Mesajlar uçtan uca şifreli **değildir**.
