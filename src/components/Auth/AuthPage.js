import React, {
  useEffect,
  useState,
} from 'react';

import {
  auth,
  db,
  firebase,
} from '../../services/firebase';

import {
  compressProfileImage,
} from '../../services/profileImage';

function friendlyAuthError(error) {
  const map = {
    'auth/invalid-email':
      'Enter a valid e-mail address.',

    'auth/user-not-found':
      'There is no account with this e-mail address.',

    'auth/wrong-password':
      'Wrong e-mail address or password.',

    'auth/invalid-credential':
      'Wrong e-mail address or password.',

    'auth/email-already-in-use':
      'This e-mail address is already in use.',

    'auth/weak-password':
      'The password needs at least 6 characters.',

    'auth/popup-closed-by-user':
      'The Google sign-in window was closed.',

    'auth/popup-blocked':
      'The browser blocked the pop-up window.',

    'auth/operation-not-allowed':
      'This sign-in method is not enabled in Firebase.',
  };

  return (
    map[error?.code] ||
    error?.message ||
    'Something went wrong.'
  );
}

export default function AuthPage() {
  const [mode, setMode] =
    useState('login');

  const [loading, setLoading] =
    useState(false);

  const [message, setMessage] =
    useState('');

  const [fullName, setFullName] =
    useState('');

  const [gender, setGender] =
    useState('');

  const [email, setEmail] =
    useState('');

  const [password, setPassword] =
    useState('');

  const [passwordAgain, setPasswordAgain] =
    useState('');

  const [photoFile, setPhotoFile] =
    useState(null);

  const [photoPreview, setPhotoPreview] =
    useState('');

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(
          photoPreview
        );
      }
    };
  }, [photoPreview]);

  const resetFields = () => {
    setMessage('');
    setFullName('');
    setGender('');
    setEmail('');
    setPassword('');
    setPasswordAgain('');
    setPhotoFile(null);

    if (photoPreview) {
      URL.revokeObjectURL(
        photoPreview
      );
    }

    setPhotoPreview('');
  };

  const switchMode = (
    nextMode
  ) => {
    resetFields();
    setMode(nextMode);
  };

  const handlePhotoChange = (
    event
  ) => {
    const file =
      event.target.files?.[0];

    if (!file) {
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (
      !allowedTypes.includes(
        file.type
      )
    ) {
      setPhotoFile(null);
      setMessage(
        'The profile photo must be a JPG, PNG or WEBP file.'
      );
      return;
    }

    if (
      file.size >
      5 * 1024 * 1024
    ) {
      setPhotoFile(null);
      setMessage(
        'The profile photo can be at most 5 MB.'
      );
      return;
    }

    if (photoPreview) {
      URL.revokeObjectURL(
        photoPreview
      );
    }

    setPhotoFile(file);
    setPhotoPreview(
      URL.createObjectURL(file)
    );
    setMessage('');
  };

  const login = async (
    event
  ) => {
    event.preventDefault();

    setLoading(true);
    setMessage('');

    try {
      await auth.signInWithEmailAndPassword(
        email.trim(),
        password
      );
    } catch (error) {
      console.error(
        'Sign-in failed:',
        error
      );

      const rawMessage =
        String(
          error?.message || ''
        ).toUpperCase();

      if (
        error?.code ===
        'auth/invalid-credential' ||
        error?.code ===
        'auth/wrong-password' ||
        error?.code ===
        'auth/user-not-found' ||
        rawMessage.includes(
          'INVALID_LOGIN_CREDENTIALS'
        )
      ) {
        setMessage(
          'Wrong e-mail address or password.'
        );
      } else if (
        error?.code ===
        'auth/invalid-email'
      ) {
        setMessage(
          'Enter a valid e-mail address.'
        );
      } else {
        setMessage(
          'Could not sign in. Please check your details.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const signInGoogle =
    async () => {
      setLoading(true);
      setMessage('');

      try {
        const provider =
          new firebase.auth.GoogleAuthProvider();

        provider.setCustomParameters({
          prompt:
            'select_account',
        });

        await auth.signInWithPopup(
          provider
        );
      } catch (error) {
        setMessage(
          friendlyAuthError(error)
        );
      } finally {
        setLoading(false);
      }
    };

  const register =
    async (event) => {
      event.preventDefault();

      setMessage('');

      const cleanName =
        fullName.trim();

      const cleanEmail =
        email.trim();

      if (
        cleanName.length < 2
      ) {
        setMessage(
          'The full name needs at least 2 characters.'
        );
        return;
      }

      if (!cleanEmail) {
        setMessage(
          'An e-mail address is required.'
        );
        return;
      }

      if (
        password.length < 6
      ) {
        setMessage(
          'The password needs at least 6 characters.'
        );
        return;
      }

      if (
        password !== passwordAgain
      ) {
        setMessage(
          'The passwords do not match.'
        );
        return;
      }

      if (!gender) {
        setMessage(
          'Please choose an option for gender.'
        );
        return;
      }

      setLoading(true);

      try {
        const credential =
          await auth.createUserWithEmailAndPassword(
            cleanEmail,
            password
          );

        let photoURL = '';

        if (photoFile) {
          photoURL =
            await compressProfileImage(
              photoFile
            );
        }

        /*
         * There is no username yet; it is chosen in the next step,
         * ProfileSetup.
         */
        await db
          .collection('users')
          .doc(
            credential.user.uid
          )
          .set({
            uid:
              credential.user.uid,

            displayName:
              cleanName,

            gender,

            about: '',

            email:
              credential.user.email ||
              cleanEmail,

            photoURL,

            role: 'user',

            createdAt:
              firebase.firestore.FieldValue.serverTimestamp(),

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          });

        /*
         * updateProfile is not used on the auth user. Firestore is our
         * source for profiles.
         */
      } catch (error) {
        console.error(
          'Registration failed:',
          error
        );

        setMessage(
          friendlyAuthError(error)
        );
      } finally {
        setLoading(false);
      }
    };

  const resetPassword =
    async (event) => {
      event.preventDefault();

      const cleanEmail =
        email.trim();

      if (!cleanEmail) {
        setMessage(
          'Enter your e-mail address first.'
        );
        return;
      }

      setLoading(true);
      setMessage('');

      try {
        await auth.sendPasswordResetEmail(
          cleanEmail
        );

        setMessage(
          'A link to reset your password was sent to your e-mail address.'
        );
      } catch (error) {
        setMessage(
          friendlyAuthError(error)
        );
      } finally {
        setLoading(false);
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
              Secure communication platform
            </div>
          </div>
        </div>

        <div className="auth-eyebrow">
          ◈ CYBERTALK ACCOUNT
        </div>

        {mode === 'login' && (
          <>
            <h1>
              Welcome back.
            </h1>

            <p className="auth-copy">
              Sign in and pick up the conversation.
            </p>

            <form
              onSubmit={login}
              className="auth-form"
            >
              <label>
                E-mail

                <input
                  value={email}
                  onChange={(event) =>
                    setEmail(
                      event.target.value
                    )
                  }
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  required
                />
              </label>

              <label>
                Password

                <input
                  value={password}
                  onChange={(event) =>
                    setPassword(
                      event.target.value
                    )
                  }
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  required
                />
              </label>

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading
                  ? 'Signing in...'
                  : 'Sign in'}
              </button>
            </form>

            <div className="divider">
              <span>or</span>
            </div>

            <button
              type="button"
              className="google-btn"
              onClick={
                signInGoogle
              }
              disabled={loading}
            >
              <span className="google-icon">
                G
              </span>

              Continue with Google
            </button>

            <div className="auth-links">
              <button
                type="button"
                onClick={() =>
                  switchMode(
                    'forgot'
                  )
                }
              >
                Forgot password
              </button>

              <span>·</span>

              <button
                type="button"
                onClick={() =>
                  switchMode(
                    'register'
                  )
                }
              >
                Create account
              </button>
            </div>
          </>
        )}

        {mode === 'register' && (
          <>
            <h1>
              Join CyberTalk.
            </h1>

            <p className="auth-copy">
              Create your account, then choose a username.
            </p>

            <form
              onSubmit={register}
              className="auth-form"
            >
              <label>
                Full name

                <input
                  value={fullName}
                  onChange={(event) =>
                    setFullName(
                      event.target.value
                    )
                  }
                  placeholder="Full name"
                  autoComplete="name"
                  required
                />
              </label>

              <label>
                E-mail

                <input
                  value={email}
                  onChange={(event) =>
                    setEmail(
                      event.target.value
                    )
                  }
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  required
                />
              </label>

              <label>
                Password

                <input
                  value={password}
                  onChange={(event) =>
                    setPassword(
                      event.target.value
                    )
                  }
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  required
                />
              </label>

              <label>
                Repeat password

                <input
                  value={
                    passwordAgain
                  }
                  onChange={(
                    event
                  ) =>
                    setPasswordAgain(
                      event.target.value
                    )
                  }
                  type="password"
                  autoComplete="new-password"
                  placeholder="Type your password again"
                  required
                />
              </label>

              <label>
                Gender

                <select
                  value={gender}
                  onChange={(event) =>
                    setGender(
                      event.target.value
                    )
                  }
                  required
                >
                  <option value="">
                    Select
                  </option>

                  <option value="male">
                    Male
                  </option>

                  <option value="female">
                    Female
                  </option>

                  <option value="prefer-not-to-say">
                    Prefer not to say
                  </option>
                </select>
              </label>

              <div className="profile-photo-picker">
                <div className="profile-photo-preview">
                  {photoPreview ? (
                    <img
                      src={
                        photoPreview
                      }
                      alt="Profile preview"
                    />
                  ) : (
                    <span>
                      CT
                    </span>
                  )}
                </div>

                <div className="profile-photo-copy">
                  <strong>
                    Profile photo
                  </strong>

                  <span>
                    Optional · JPG, PNG or WEBP
                  </span>

                  <label className="photo-select-btn">
                    Choose photo

                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={
                        handlePhotoChange
                      }
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading
                  ? 'Creating account...'
                  : 'Create account'}
              </button>
            </form>

            <div className="auth-links centered">
              <span>
                Already have an account?
              </span>

              <button
                type="button"
                onClick={() =>
                  switchMode(
                    'login'
                  )
                }
              >
                Sign in
              </button>
            </div>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <h1>
              Reset your password.
            </h1>

            <p className="auth-copy">
              Enter your e-mail address and we will send you a link to reset
              your password.
            </p>

            <form
              onSubmit={
                resetPassword
              }
              className="auth-form"
            >
              <label>
                E-mail

                <input
                  value={email}
                  onChange={(event) =>
                    setEmail(
                      event.target.value
                    )
                  }
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  required
                />
              </label>

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading
                  ? 'Sending...'
                  : 'Send reset link'}
              </button>
            </form>

            <div className="auth-links centered">
              <button
                type="button"
                onClick={() =>
                  switchMode(
                    'login'
                  )
                }
              >
                Back to sign-in
              </button>
            </div>
          </>
        )}

        {message && (
          <div className="auth-message">
            {message}
          </div>
        )}

        <div className="auth-foot">
          CyberTalk · Secure communication platform
        </div>
      </section>
    </main>
  );
}