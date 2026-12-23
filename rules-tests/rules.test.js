// Each test signs in as an invented user and asks the real rules in the
// Firestore emulator. "Mallory" is the one who tries what must not work.
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const CHAT = 'alice_bob';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cybertalk',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});

after(() => env.cleanup());

const as = (uid) => env.authenticatedContext(uid).firestore();

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const uid of ['alice', 'bob', 'mallory']) {
      await setDoc(doc(db, 'users', uid), {
        uid, username: `${uid}1`, displayName: uid, role: 'user',
      });
      await setDoc(doc(db, 'usernames', `${uid}1`), { uid });
    }
    await setDoc(doc(db, 'conversations', CHAT), {
      conversationId: CHAT,
      participants: ['alice', 'bob'],
      lastMessage: 'hi',
      archivedBy: ['bob'],
    });
    await setDoc(doc(db, 'messages', 'm1'), message());
  });
});

function message(over = {}) {
  return {
    conversationId: CHAT, type: 'text', text: 'hi',
    uid: 'alice', senderId: 'alice', receiverId: 'bob',
    deliveredTo: [], readBy: [], ...over,
  };
}

// ---- profiles ------------------------------------------------------------

test('nobody reads a profile without signing in', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'users', 'alice')));
});

test('an e-mail address cannot be stored in a public profile', async () => {
  await assertFails(setDoc(doc(as('dave'), 'users', 'dave'), {
    uid: 'dave', role: 'user', email: 'dave@example.com',
  }));
  await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), {
    email: 'alice@example.com',
  }));
});

test('an old profile can drop its e-mail address', async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(
    doc(c.firestore(), 'users', 'alice'), { email: 'alice@example.com' },
  ));
  await assertSucceeds(updateDoc(doc(as('alice'), 'users', 'alice'), {
    email: deleteField(),
  }));
});

test('registering with a password creates the profile', async () => {
  await assertSucceeds(setDoc(doc(as('dave'), 'users', 'dave'), {
    uid: 'dave', displayName: 'Dave', gender: 'x', about: '', photoURL: '',
    role: 'user', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
});

test('a first sign-in with Google can choose a username', async () => {
  const db = as('dave');
  await assertSucceeds(runTransaction(db, async (t) => {
    await t.get(doc(db, 'usernames', 'dave1'));
    t.set(doc(db, 'usernames', 'dave1'), { uid: 'dave' }, { merge: true });
    t.set(doc(db, 'users', 'dave'), {
      uid: 'dave', username: 'dave1', displayName: 'Dave', about: '', photoURL: '',
      role: 'user', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }, { merge: true });
  }));
});

test('nobody makes themselves an admin', async () => {
  await assertFails(updateDoc(doc(as('mallory'), 'users', 'mallory'), { role: 'admin' }));
  await assertFails(setDoc(doc(as('dave'), 'users', 'dave'), { uid: 'dave', role: 'admin' }));
});

test('nobody edits the profile of somebody else', async () => {
  await assertFails(updateDoc(doc(as('mallory'), 'users', 'alice'), { about: 'x' }));
});

test('a profile cannot show the username of somebody else', async () => {
  await assertFails(updateDoc(doc(as('mallory'), 'users', 'mallory'), { username: 'alice1' }));
  await assertFails(setDoc(doc(as('mallory'), 'usernames', 'alice1'), { uid: 'mallory' }));
});

test('the owner edits name, text and photo', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users', 'alice'), {
    displayName: 'Alice', about: 'hello', updatedAt: serverTimestamp(),
  }, { merge: true }));
});

// ---- conversations ---------------------------------------------------------

test('only the two participants read a conversation', async () => {
  await assertSucceeds(getDoc(doc(as('bob'), 'conversations', CHAT)));
  await assertFails(getDoc(doc(as('mallory'), 'conversations', CHAT)));
});

test('the chat list query works', async () => {
  await assertSucceeds(getDocs(query(
    collection(as('alice'), 'conversations'),
    where('participants', 'array-contains', 'alice'),
  )));
});

test('a chat that does not exist yet can be opened', async () => {
  const db = as('alice');
  await assertSucceeds(getDoc(doc(db, 'conversations', 'alice_dave')));
  await assertSucceeds(getDocs(query(
    collection(db, 'messages'), where('conversationId', '==', 'alice_dave'),
  )));
});

test('a participant cannot let a third person in', async () => {
  await assertFails(updateDoc(doc(as('bob'), 'conversations', CHAT), {
    participants: ['alice', 'bob', 'mallory'],
  }));
});

test('a participant cannot push the other one out', async () => {
  await assertFails(updateDoc(doc(as('bob'), 'conversations', CHAT), {
    participants: ['bob', 'mallory'],
  }));
});

test('nobody occupies the conversation of two other people', async () => {
  await assertFails(setDoc(doc(as('mallory'), 'conversations', 'alice_dave'), {
    conversationId: 'alice_dave', participants: ['mallory', 'dave'],
  }));
});

test('pinning, muting and archiving are possible for oneself only', async () => {
  const chat = doc(as('alice'), 'conversations', CHAT);
  await assertSucceeds(setDoc(chat, { pinnedBy: arrayUnion('alice') }, { merge: true }));
  await assertSucceeds(setDoc(chat, { pinnedBy: arrayRemove('alice') }, { merge: true }));
  await assertFails(setDoc(chat, { mutedBy: arrayUnion('bob') }, { merge: true }));
  await assertFails(setDoc(chat, { archivedBy: arrayRemove('bob') }, { merge: true }));
  await assertFails(setDoc(chat, { deletedFor: arrayUnion('bob') }, { merge: true }));
});

// ---- messages --------------------------------------------------------------

function send(db, from, to, id = [from, to].sort().join('_')) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', id), {
    conversationId: id, participants: [from, to], lastMessage: 'hey',
    lastSenderId: from, lastMessageAt: serverTimestamp(), updatedAt: serverTimestamp(),
    deletedFor: arrayRemove(from), archivedBy: arrayRemove(from),
  }, { merge: true });
  batch.set(doc(collection(db, 'messages')), message({
    conversationId: id, uid: from, senderId: from, receiverId: to,
    createdAt: serverTimestamp(),
  }));
  return batch.commit();
}

test('the first message creates the chat', async () => {
  await assertSucceeds(send(as('alice'), 'alice', 'mallory'));
});

test('either side can answer in an existing chat', async () => {
  await assertSucceeds(send(as('bob'), 'bob', 'alice'));
  await assertSucceeds(send(as('alice'), 'alice', 'bob'));
});

test('a stranger neither reads nor writes messages', async () => {
  const db = as('mallory');
  await assertFails(getDoc(doc(db, 'messages', 'm1')));
  await assertFails(getDocs(query(
    collection(db, 'messages'), where('conversationId', '==', CHAT),
  )));
  await assertFails(setDoc(doc(db, 'messages', 'm2'), message({
    uid: 'mallory', senderId: 'mallory',
  })));
});

test('nobody writes a message in the name of somebody else', async () => {
  await assertFails(setDoc(doc(as('bob'), 'messages', 'm2'), message()));
});

test('a message cannot name a receiver outside the chat', async () => {
  await assertFails(setDoc(doc(as('alice'), 'messages', 'm2'), message({ receiverId: 'mallory' })));
});

test('the queries of the chat list work', async () => {
  const messages = collection(as('bob'), 'messages');
  await assertSucceeds(getDocs(query(messages, where('receiverId', '==', 'bob'))));
  await assertSucceeds(getDocs(query(messages, where('senderId', '==', 'bob'))));
});

test('only the sender edits a message or deletes it for everyone', async () => {
  const edit = { text: 'changed', editedAt: serverTimestamp() };
  const remove = { deletedForEveryone: true, deletedAt: serverTimestamp() };
  await assertFails(updateDoc(doc(as('bob'), 'messages', 'm1'), edit));
  await assertFails(updateDoc(doc(as('bob'), 'messages', 'm1'), remove));
  await assertSucceeds(updateDoc(doc(as('alice'), 'messages', 'm1'), edit));
  await assertSucceeds(updateDoc(doc(as('alice'), 'messages', 'm1'), remove));
});

test('a reaction carries only the own user id', async () => {
  const mine = doc(as('bob'), 'messages', 'm1');
  await assertSucceeds(updateDoc(mine, { 'reactions.bob': '👍' }));
  await assertFails(updateDoc(mine, { 'reactions.alice': '👍' }));
  await assertFails(updateDoc(doc(as('mallory'), 'messages', 'm1'), { 'reactions.mallory': '👍' }));
});

test('receipts: the sender notes delivery, the reader notes reading', async () => {
  await assertSucceeds(updateDoc(doc(as('alice'), 'messages', 'm1'), { deliveredTo: arrayUnion('bob') }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'messages', 'm1'), { readBy: arrayUnion('bob') }));
  await assertFails(updateDoc(doc(as('alice'), 'messages', 'm1'), { readBy: arrayUnion('mallory') }));
  await assertFails(updateDoc(doc(as('mallory'), 'messages', 'm1'), { readBy: arrayUnion('mallory') }));
});

test('"deleted for me" is private', async () => {
  const id = 'bob_m1';
  await assertSucceeds(setDoc(doc(as('bob'), 'messageDeletions', id), {
    uid: 'bob', messageId: 'm1', conversationId: CHAT,
  }));
  await assertFails(getDoc(doc(as('alice'), 'messageDeletions', id)));
  await assertSucceeds(getDocs(query(
    collection(as('bob'), 'messageDeletions'), where('uid', '==', 'bob'),
  )));
});
