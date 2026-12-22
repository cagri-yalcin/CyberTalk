import React, {
  useEffect,
  useRef,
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

function Avatar({
  user,
  large = false,
}) {
  if (user.photoURL) {
    return (
      <img
        src={user.photoURL}
        alt=""
        className={`profile-avatar ${large ? 'large' : ''
          }`}
      />
    );
  }

  const initials = (
    user.displayName || 'CT'
  )
    .split(' ')
    .slice(0, 2)
    .map(
      (part) => part[0]
    )
    .join('')
    .toUpperCase();

  return (
    <div
      className={`profile-avatar profile-avatar-fallback ${large ? 'large' : ''
        }`}
    >
      {initials || 'CT'}
    </div>
  );
}

function formatDate(
  timestamp
) {
  if (
    !timestamp?.toDate
  ) {
    return '—';
  }

  return timestamp
    .toDate()
    .toLocaleDateString(
      'en-GB',
      {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }
    );
}

export default function ProfilePanel({
  user,
  isOwnProfile = false,
  onClose,
}) {
  const [
    profile,
    setProfile,
  ] = useState(null);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    editingName,
    setEditingName,
  ] = useState(false);

  const [
    editingAbout,
    setEditingAbout,
  ] = useState(false);

  const [
    name,
    setName,
  ] = useState('');

  const [
    about,
    setAbout,
  ] = useState('');

  const [
    gender,
    setGender,
  ] = useState('');

  const [
    saving,
    setSaving,
  ] = useState(false);

  const [
    photoSaving,
    setPhotoSaving,
  ] = useState(false);

  const [
    notice,
    setNotice,
  ] = useState(null);

  const noticeTimer =
    useRef(null);

  useEffect(() => {
    let alive = true;

    setLoading(true);
    setNotice(null);

    db.collection('users')
      .doc(user.uid)
      .get()
      .then(
        (snapshot) => {
          if (!alive) {
            return;
          }

          const data =
            snapshot.data() ||
            {};

          setProfile(data);

          setName(
            data.displayName ||
            user.displayName ||
            ''
          );

          setAbout(
            data.about || ''
          );

          setGender(
            data.gender || ''
          );
        }
      )
      .catch((error) => {
        console.error(
          'Could not load the profile:',
          error
        );

        if (alive) {
          showNotice(
            'The profile could not be loaded.',
            'error'
          );
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });

    return () => {
      alive = false;

      if (noticeTimer.current) {
        clearTimeout(
          noticeTimer.current
        );
      }
    };
  }, [user]);

  const showNotice =
    (
      text,
      type = 'success'
    ) => {
      setNotice({
        text,
        type,
      });

      if (noticeTimer.current) {
        clearTimeout(
          noticeTimer.current
        );
      }

      noticeTimer.current =
        setTimeout(() => {
          setNotice(null);
        }, 3000);
    };

  const saveName = async (
    event
  ) => {
    event.preventDefault();

    if (!isOwnProfile) {
      return;
    }

    const cleanName =
      name.trim();

    if (
      cleanName.length < 2
    ) {
      showNotice(
        'The full name needs at least 2 characters.',
        'error'
      );
      return;
    }

    setSaving(true);

    try {
      await db
        .collection('users')
        .doc(user.uid)
        .set(
          {
            displayName:
              cleanName,

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          },
          {
            merge: true,
          }
        );

      setProfile(
        (current) => ({
          ...(current || {}),
          displayName:
            cleanName,
        })
      );

      setEditingName(false);

      showNotice(
        'Your name was updated.'
      );
    } catch (error) {
      console.error(
        'The name could not be updated:',
        error
      );

      showNotice(
        'The name could not be updated.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const saveAbout = async (
    event
  ) => {
    event.preventDefault();

    if (!isOwnProfile) {
      return;
    }

    const cleanAbout =
      about.trim();

    if (
      cleanAbout.length >
      150
    ) {
      showNotice(
        '"About" can have at most 150 characters.',
        'error'
      );
      return;
    }

    setSaving(true);

    try {
      await db
        .collection('users')
        .doc(user.uid)
        .set(
          {
            about:
              cleanAbout,

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          },
          {
            merge: true,
          }
        );

      setProfile(
        (current) => ({
          ...(current || {}),
          about:
            cleanAbout,
        })
      );

      setEditingAbout(false);

      showNotice(
        '"About" was updated.'
      );
    } catch (error) {
      console.error(
        '"About" could not be updated:',
        error
      );

      showNotice(
        '"About" could not be updated.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const saveGender =
    async (value) => {
      if (!isOwnProfile) {
        return;
      }

      setGender(value);

      try {
        await db
          .collection('users')
          .doc(user.uid)
          .set(
            {
              gender: value,

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );

        setProfile(
          (current) => ({
            ...(current || {}),
            gender: value,
          })
        );

        showNotice(
          'Gender was updated.'
        );
      } catch (error) {
        console.error(
          'Gender could not be updated:',
          error
        );

        showNotice(
          'Gender could not be updated.',
          'error'
        );
      }
    };

  const changePhoto =
    async (event) => {
      if (!isOwnProfile) {
        return;
      }

      const input =
        event.currentTarget;

      const file =
        input?.files?.[0];

      if (!file) {
        return;
      }

      setPhotoSaving(true);

      try {
        const photoURL =
          await compressProfileImage(
            file
          );

        await db
          .collection('users')
          .doc(user.uid)
          .set(
            {
              photoURL,

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );

        setProfile(
          (current) => ({
            ...(current || {}),
            photoURL,
          })
        );

        showNotice(
          'The profile photo was changed.'
        );
      } catch (error) {
        console.error(
          'The profile photo could not be changed:',
          error
        );

        showNotice(
          error.message ||
          'The profile photo could not be changed.',
          'error'
        );
      } finally {
        setPhotoSaving(false);

        if (input) {
          input.value = '';
        }
      }
    };

  const removePhoto =
    async () => {
      if (!isOwnProfile) {
        return;
      }

      setPhotoSaving(true);

      try {
        await db
          .collection('users')
          .doc(user.uid)
          .set(
            {
              photoURL: '',

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );

        setProfile(
          (current) => ({
            ...(current || {}),
            photoURL: '',
          })
        );

        showNotice(
          'The profile photo was removed.'
        );
      } catch (error) {
        console.error(
          'The profile photo could not be removed:',
          error
        );

        showNotice(
          'The profile photo could not be removed.',
          'error'
        );
      } finally {
        setPhotoSaving(false);
      }
    };

  const displayName =
    profile?.displayName ||
    user.displayName ||
    'CyberTalk user';

  const username =
    profile?.username || '';

  const currentAbout =
    profile?.about || '';

  const genderLabel =
    profile?.gender === 'male'
      ? 'Male'
      : profile?.gender ===
        'female'
        ? 'Female'
        : profile?.gender ===
          'prefer-not-to-say'
          ? 'Prefers not to say'
          : 'Not given';

  return (
    <div
      className="profile-overlay"
      onClick={onClose}
    >
      <section
        className="profile-panel"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <header className="profile-header">
          <div>
            <div className="profile-kicker">
              {isOwnProfile
                ? 'MY ACCOUNT'
                : 'USER PROFILE'}
            </div>

            <h2>
              {isOwnProfile
                ? 'My profile'
                : 'Profile'}
            </h2>
          </div>

          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {notice && (
          <div
            className={`profile-notice ${notice.type ===
                'error'
                ? 'error'
                : 'success'
              }`}
          >
            {notice.text}
          </div>
        )}

        <div className="profile-content">
          <div className="profile-hero">
            <Avatar
              user={{
                ...user,
                ...(profile || {}),
              }}
              large
            />

            <div className="profile-identity">
              <strong>
                {displayName}
              </strong>

              <span>
                @{username ||
                  'user'}
              </span>

              <span className="profile-status">
                <i></i>
                Online
              </span>
            </div>
          </div>

          {loading ? (
            <div className="profile-loading">
              Loading profile...
            </div>
          ) : (
            <>
              {isOwnProfile && (
                <div className="profile-section">
                  <div className="profile-section-title">
                    PROFILE PHOTO
                  </div>

                  <div className="profile-photo-actions">
                    <label className="profile-action-btn">
                      {photoSaving
                        ? 'Processing...'
                        : 'Change photo'}

                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={
                          changePhoto
                        }
                        hidden
                        disabled={
                          photoSaving
                        }
                      />
                    </label>

                    {profile?.photoURL && (
                      <button
                        type="button"
                        className="profile-action-btn secondary"
                        onClick={
                          removePhoto
                        }
                        disabled={
                          photoSaving
                        }
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="profile-section">
                <div className="profile-section-title">
                  ACCOUNT DETAILS
                </div>

                {isOwnProfile && (
                  <div className="profile-field">
                    <span>
                      E-mail
                    </span>

                    <strong>
                      {profile?.email ||
                        user.email ||
                        '—'}
                    </strong>
                  </div>
                )}

                <div className="profile-field">
                  <span>
                    Username
                  </span>

                  <strong className="full-username">
                    @{username ||
                      '—'}
                  </strong>
                </div>

                <div className="profile-field">
                  <span>
                    Joined
                  </span>

                  <strong>
                    {formatDate(
                      profile?.createdAt
                    )}
                  </strong>
                </div>
              </div>

              <div className="profile-section">
                <div className="profile-section-title">
                  PROFILE
                </div>

                {isOwnProfile ? (
                  !editingName ? (
                    <div className="profile-action-row">
                      <div>
                        <span>
                          Full name
                        </span>

                        <strong>
                          {displayName}
                        </strong>
                      </div>

                      <button
                        type="button"
                        className="profile-action-btn"
                        onClick={() => {
                          setName(
                            displayName
                          );

                          setEditingName(
                            true
                          );
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  ) : (
                    <form
                      className="profile-edit-form"
                      onSubmit={
                        saveName
                      }
                    >
                      <label>
                        Full name

                        <input
                          value={name}
                          onChange={(
                            event
                          ) =>
                            setName(
                              event.target.value
                            )
                          }
                          autoFocus
                        />
                      </label>

                      <div className="profile-edit-actions">
                        <button
                          type="button"
                          className="profile-action-btn secondary"
                          onClick={() =>
                            setEditingName(
                              false
                            )
                          }
                          disabled={
                            saving
                          }
                        >
                          Cancel
                        </button>

                        <button
                          type="submit"
                          className="profile-action-btn primary"
                          disabled={
                            saving
                          }
                        >
                          {saving
                            ? 'Saving...'
                            : 'Save'}
                        </button>
                      </div>
                    </form>
                  )
                ) : (
                  <div className="profile-action-row read-only">
                    <div>
                      <span>
                        Full name
                      </span>

                      <strong>
                        {displayName}
                      </strong>
                    </div>
                  </div>
                )}

                {isOwnProfile ? (
                  !editingAbout ? (
                    <div className="profile-action-row">
                      <div>
                        <span>
                          About
                        </span>

                        <strong>
                          {currentAbout ||
                            'Nothing added yet.'}
                        </strong>
                      </div>

                      <button
                        type="button"
                        className="profile-action-btn"
                        onClick={() => {
                          setAbout(
                            currentAbout
                          );

                          setEditingAbout(
                            true
                          );
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  ) : (
                    <form
                      className="profile-edit-form"
                      onSubmit={
                        saveAbout
                      }
                    >
                      <label>
                        About

                        <textarea
                          value={
                            about
                          }
                          maxLength={
                            150
                          }
                          onChange={(
                            event
                          ) =>
                            setAbout(
                              event.target.value
                            )
                          }
                          autoFocus
                        />
                      </label>

                      <div className="profile-edit-actions">
                        <button
                          type="button"
                          className="profile-action-btn secondary"
                          onClick={() =>
                            setEditingAbout(
                              false
                            )
                          }
                          disabled={
                            saving
                          }
                        >
                          Cancel
                        </button>

                        <button
                          type="submit"
                          className="profile-action-btn primary"
                          disabled={
                            saving
                          }
                        >
                          {saving
                            ? 'Saving...'
                            : 'Save'}
                        </button>
                      </div>
                    </form>
                  )
                ) : (
                  <div className="profile-action-row read-only">
                    <div>
                      <span>
                        About
                      </span>

                      <strong>
                        {currentAbout ||
                          'Nothing added yet.'}
                      </strong>
                    </div>
                  </div>
                )}

                <div className="profile-action-row">
                  <div>
                    <span>
                      Gender
                    </span>

                    <strong>
                      {genderLabel}
                    </strong>
                  </div>

                  {isOwnProfile && (
                    <select
                      className="profile-select"
                      value={
                        gender || ''
                      }
                      onChange={(
                        event
                      ) =>
                        saveGender(
                          event.target.value
                        )
                      }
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
                  )}
                </div>
              </div>

              {isOwnProfile && (
                <div className="profile-section danger-section">
                  <div className="profile-section-title">
                    ACCOUNT
                  </div>

                  <button
                    type="button"
                    className="logout-btn"
                    onClick={() =>
                      auth.signOut()
                    }
                  >
                    <span>↪</span>
                    Sign out
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}