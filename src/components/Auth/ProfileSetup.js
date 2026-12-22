import React, { useState } from 'react';

import {
  db,
  firebase,
  auth,
} from '../../services/firebase';

const USERNAME_PATTERN =
  /^[a-zA-Z0-9._]{3,20}$/;

export default function ProfileSetup({
  user,
  onComplete,
  onSignOut,
}) {
  const [
    username,
    setUsername,
  ] = useState('');

  const [
    saving,
    setSaving,
  ] = useState(false);

  const [
    message,
    setMessage,
  ] = useState('');

  const save = async (
    event
  ) => {
    event.preventDefault();

    const cleanUsername =
      username
        .trim()
        .toLowerCase();

    if (
      !USERNAME_PATTERN.test(
        cleanUsername
      )
    ) {
      setMessage(
        'A username has 3-20 characters: letters, digits, dots and underscores only.'
      );

      return;
    }

    setSaving(true);
    setMessage('');

    const usernameRef =
      db
        .collection('usernames')
        .doc(cleanUsername);

    const profileRef =
      db
        .collection('users')
        .doc(user.uid);

    try {
      await db.runTransaction(
        async (transaction) => {
          const usernameSnapshot =
            await transaction.get(
              usernameRef
            );

          if (
            usernameSnapshot.exists &&
            usernameSnapshot.data()
              .uid !== user.uid
          ) {
            throw new Error(
              'This username is already taken.'
            );
          }

          transaction.set(
            usernameRef,
            {
              uid: user.uid,

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );

          transaction.set(
            profileRef,
            {
              uid: user.uid,

              username:
                cleanUsername,

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );
        }
      );

      /*
       * Enter the app only after the username has really been written to
       * Firestore.
       */
      onComplete();
    } catch (error) {
      console.error(
        'The username could not be saved:',
        error
      );

      setMessage(
        error.message ||
          'The username could not be saved.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card auth-card-wide">

        <div className="brand-row">
          <div className="brand-mark">
            CT
          </div>

          <div>
            <div className="brand-name">
              CyberTalk
            </div>

            <div className="brand-subtitle">
              Complete your profile
            </div>
          </div>
        </div>

        <div className="auth-eyebrow">
          ◈ ONE LAST STEP
        </div>

        <h1>
          Choose your username.
        </h1>

        <p className="auth-copy">
          Pick a unique username so that people can find you on CyberTalk.
        </p>

        <form
          onSubmit={save}
          className="auth-form"
        >
          <label>
            Username

            <div className="username-input">
              <span>@</span>

              <input
                value={username}
                onChange={(event) =>
                  setUsername(
                    event.target.value.replace(
                      /\s/g,
                      ''
                    )
                  )
                }
                placeholder="username"
                maxLength={20}
                autoFocus
                required
              />
            </div>
          </label>

          <button
            type="submit"
            className="primary-btn"
            disabled={saving}
          >
            {saving
              ? 'Saving...'
              : 'Create my CyberTalk profile'}
          </button>
        </form>

        {message && (
          <div className="auth-message">
            {message}
          </div>
        )}

        <button
          type="button"
          className="secondary-btn"
          onClick={() =>
            onSignOut
              ? onSignOut()
              : auth.signOut()
          }
          disabled={saving}
        >
          Sign in with another account
        </button>

        <div className="auth-foot">
          CyberTalk · Secure communication platform
        </div>

      </section>
    </main>
  );
}
