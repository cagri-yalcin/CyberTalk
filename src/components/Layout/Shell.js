import React, {
  useEffect,
  useState,
} from 'react';

import {
  db,
  firebase,
  rtdb,
} from '../../services/firebase';

import UsersList from '../Users/UsersList';
import ConversationsList from '../Chat/ConversationsList';
import Conversation from '../Chat/Conversation';
import ProfilePanel from '../Profile/ProfilePanel';

export default function Shell({
  user,
  search,
  setSearch,
  selectedUser,
  setSelectedUser,
}) {
  const [
    profileTarget,
    setProfileTarget,
  ] = useState(null);

  const [
    currentProfile,
    setCurrentProfile,
  ] = useState(null);

  const [
    showArchived,
    setShowArchived,
  ] = useState(false);

  /*
   * Listen to the user profile in real time
   */
  useEffect(() => {
    const unsubscribe =
      db
        .collection('users')
        .doc(user.uid)
        .onSnapshot(
          (snapshot) => {
            setCurrentProfile(
              snapshot.data() || {}
            );
          },
          (error) => {
            console.error(
              'Could not listen to the profile:',
              error
            );
          }
        );

    return unsubscribe;
  }, [user.uid]);

  /*
   * CyberTalk presence: tracks online / offline through the Realtime
   * Database.
   */
  useEffect(() => {
    if (!user?.uid) {
      return undefined;
    }

    const userStatusRef =
      rtdb.ref(
        `status/${user.uid}`
      );

    const connectedRef =
      rtdb.ref('.info/connected');

    const handleConnection =
      async (snapshot) => {
        if (snapshot.val() !== true) {
          return;
        }

        try {
          /*
           * If the connection drops, Firebase writes the offline state by
           * itself.
           */
          await userStatusRef
            .onDisconnect()
            .set({
              isOnline: false,
              lastSeen:
                firebase.database.ServerValue
                  .TIMESTAMP,
            });

          /*
           * Online now.
           */
          await userStatusRef.set({
            isOnline: true,
            lastSeen:
              firebase.database.ServerValue
                .TIMESTAMP,
          });
        } catch (error) {
          console.error(
            'Presence could not be updated:',
            error
          );
        }
      };

    connectedRef.on(
      'value',
      handleConnection
    );

    return () => {
      connectedRef.off(
        'value',
        handleConnection
      );

      /*
       * If the app closes properly, go offline at once.
       */
      userStatusRef
        .set({
          isOnline: false,
          lastSeen:
            firebase.database.ServerValue
              .TIMESTAMP,
        })
        .catch((error) => {
          console.error(
            'Offline state could not be updated:',
            error
          );
        });
    };
  }, [user?.uid]);

  const ownUser = {
    ...user,
    ...(currentProfile || {}),
  };

  const selectUser =
    (nextUser) => {
      setSelectedUser(
        nextUser
      );

      setSearch('');
      setShowArchived(false);
    };

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand-row compact">
            <div className="brand-mark small">
              CT
            </div>

            <div>
              <div className="brand-name">
                CyberTalk
              </div>

              <div className="brand-subtitle">
                Secure communication
              </div>
            </div>
          </div>

          <button
            type="button"
            className="current-user current-user-button"
            onClick={() =>
              setProfileTarget(
                ownUser
              )
            }
          >
            {ownUser.photoURL ? (
              <img
                src={ownUser.photoURL}
                alt=""
                className="avatar"
              />
            ) : (
              <div className="avatar avatar-fallback">
                {(ownUser.displayName ||
                  'CT')
                  .split(' ')
                  .slice(0, 2)
                  .map(
                    (part) =>
                      part[0]
                  )
                  .join('')
                  .toUpperCase()}
              </div>
            )}

            <div className="current-user-text">
              <strong>
                {ownUser.displayName ||
                  'User'}
              </strong>

              <span>
                {ownUser.username
                  ? `@${ownUser.username}`
                  : 'Online'}
              </span>
            </div>

            <span className="profile-chevron">
              ›
            </span>
          </button>
        </div>

        <div className="search-wrap">
          <span>⌕</span>

          <input
            value={search}
            onChange={(event) =>
              setSearch(
                event.target.value
              )
            }
            placeholder="Search @username..."
          />
        </div>

        {search.trim() ? (
          <UsersList
            currentUser={user}
            search={search}
            selectedUser={
              selectedUser
            }
            onSelect={
              selectUser
            }
          />
        ) : (
          <>
            <div className="sidebar-list-header">
              <div className="section-label">
                {showArchived
                  ? 'ARCHIVED'
                  : 'CHATS'}
              </div>

              <button
                type="button"
                className={`archive-toggle ${showArchived
                  ? 'active'
                  : ''
                  }`}
                onClick={() =>
                  setShowArchived(
                    (value) =>
                      !value
                  )
                }
              >
                {showArchived
                  ? 'Chats'
                  : 'Archive'}
              </button>
            </div>

            <ConversationsList
              currentUser={user}
              selectedUser={
                selectedUser
              }
              archived={
                showArchived
              }
              onSelect={
                selectUser
              }
            />
          </>
        )}
      </aside>

      <main className="chat-panel">
        {selectedUser ? (
          <Conversation
            key={`${user.uid}:${selectedUser.uid}`}
            currentUser={
              ownUser
            }
            otherUser={
              selectedUser
            }
            onViewProfile={() =>
              setProfileTarget(
                selectedUser
              )
            }
            onCloseConversation={() =>
              setSelectedUser(
                null
              )
            }
          />
        ) : (
          <section className="empty-chat">
            <div className="empty-logo">
              CT
            </div>

            <h1>
              Welcome to CyberTalk.
            </h1>

            <p>
              Pick a chat or search for @username.
            </p>

            <span>
              Real-time messaging · Powered by Firebase
            </span>
          </section>
        )}
      </main>

      {profileTarget && (
        <ProfilePanel
          user={profileTarget}
          isOwnProfile={
            profileTarget.uid ===
            user.uid
          }
          onClose={() =>
            setProfileTarget(
              null
            )
          }
        />
      )}
    </div>
  );
}