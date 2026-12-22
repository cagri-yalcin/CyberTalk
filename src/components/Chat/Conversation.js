import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  db,
  firebase,
  rtdb,
} from '../../services/firebase';

import {
  uploadToCloudinary,
} from '../../services/cloudinary';

import {
  getConversationId,
  formatMessageTime,
} from '../../services/chat';

import MessageBubble from './MessageBubble';
import MessageActions from './MessageActions';
import EmojiPicker from './EmojiPicker';
import GifPicker from './GifPicker';
import ComposerTools from './ComposerTools';

function Avatar({ user }) {
  if (user?.photoURL) {
    return (
      <img
        src={user.photoURL}
        alt=""
        className="avatar"
      />
    );
  }

  const initials = (
    user?.displayName || 'CT'
  )
    .split(' ')
    .slice(0, 2)
    .map(
      (part) => part[0]
    )
    .join('')
    .toUpperCase();

  return (
    <div className="avatar avatar-fallback">
      {initials || 'CT'}
    </div>
  );
}

function getMessageText(message) {
  if (message.type === 'gif') {
    return 'GIF';
  }

  if (
    message.type === 'image'
  ) {
    return 'Photo';
  }

  if (
    message.type === 'file'
  ) {
    return message.fileName || 'File';
  }

  return message.text || '';
}

export default function Conversation({
  currentUser,
  otherUser,
  onViewProfile,
  onCloseConversation,
}) {
  const [
    showMenu,
    setShowMenu,
  ] = useState(false);

  const [
    messages,
    setMessages,
  ] = useState([]);

  const [
    draft,
    setDraft,
  ] = useState('');

  const [
    selectedPhotos,
    setSelectedPhotos,
  ] = useState([]);

  const [
    previewPhoto,
    setPreviewPhoto,
  ] = useState(null);

  const [
    conversationMeta,
    setConversationMeta,
  ] = useState(null);

  const [
    deletedMessageIds,
    setDeletedMessageIds,
  ] = useState(new Set());

  const deletedMessageIdsRef =
    useRef(new Set());

  const [
    messageMenu,
    setMessageMenu,
  ] = useState(null);

  const [
    showEmojiPicker,
    setShowEmojiPicker,
  ] = useState(false);

  const [
    showGifPicker,
    setShowGifPicker,
  ] = useState(false);

  const [
    showComposerTools,
    setShowComposerTools,
  ] = useState(false);

  const photoInputRef = useRef(null);

  const fileInputRef = useRef(null);

  const [
    selectedFile,
    setSelectedFile,
  ] = useState(null);

  const [
    deletionsLoaded,
    setDeletionsLoaded,
  ] = useState(false);

  const [
    otherUserOnline,
    setOtherUserOnline,
  ] = useState(false);

  const [
    replyTo,
    setReplyTo,
  ] = useState(null);

  const [
    editingMessage,
    setEditingMessage,
  ] = useState(null);

  const [
    editSaving,
    setEditSaving,
  ] = useState(false);

  const [
    forwardMessage,
    setForwardMessage,
  ] = useState(null);

  const [
    usersForForward,
    setUsersForForward,
  ] = useState([]);

  const [
    forwardLoading,
    setForwardLoading,
  ] = useState(false);

  const [
    reactionLoading,
    setReactionLoading,
  ] = useState(false);

  const endRef =
    useRef(null);

  const menuRef =
    useRef(null);

  const messageMenuRef =
    useRef(null);

  // Lock against a double submit: even if one user action fires twice,
  // only one upload/batch runs.
  const sendingRef =
    useRef(false);

  const conversationId =
    getConversationId(
      currentUser.uid,
      otherUser.uid
    );

  const ensureConversation =
    async () => {
      await db
        .collection(
          'conversations'
        )
        .doc(conversationId)
        .set(
          {
            conversationId,

            participants: [
              currentUser.uid,
              otherUser.uid,
            ],

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          },
          {
            merge: true,
          }
        );
    };

  /*
   * Metadata of the active chat
   */
  useEffect(() => {
    const unsubscribe =
      db
        .collection(
          'conversations'
        )
        .doc(conversationId)
        .onSnapshot(
          (snapshot) => {
            setConversationMeta(
              snapshot.exists
                ? snapshot.data()
                : null
            );
          },
          (error) => {
            console.error(
              'Could not load the conversation:',
              error
            );
          }
        );

    return unsubscribe;
  }, [
    conversationId,
  ]);

  /*
   * Listen to what this user has "deleted for me".
   */
  useEffect(() => {
    const unsubscribe =
      db
        .collection(
          'messageDeletions'
        )
        .where(
          'uid',
          '==',
          currentUser.uid
        )
        .onSnapshot(
          (snapshot) => {
            const ids =
              new Set();

            snapshot.docs.forEach(
              (doc) => {
                const data =
                  doc.data();

                if (
                  data.conversationId ===
                  conversationId
                ) {
                  ids.add(
                    data.messageId
                  );
                }
              }
            );

            setDeletedMessageIds(
              ids
            );
            setDeletionsLoaded(true);
          },
          (error) => {
            console.error(
              'Could not load deleted messages:',
              error
            );

            setDeletionsLoaded(true);
          }
        );

    return unsubscribe;
  }, [
    currentUser.uid,
    conversationId,
  ]);
  useEffect(() => {
    deletedMessageIdsRef.current =
      deletedMessageIds;
  }, [
    deletedMessageIds,
  ]);

  /*
   * Receive messages live.
   */
  /*
   * Listen to all messages of the active chat with one Firestore
   * query, so that sent, received and forwarded messages come through
   * the same stream. This keeps messages from vanishing when the chat
   * changes, and a forwarded message from showing in the sidebar but
   * not in the chat.
   */
  useEffect(() => {
    if (!deletionsLoaded) {
      return undefined;
    }

    setMessages([]);
    setMessageMenu(null);

    const unsubscribe =
      db
        .collection('messages')
        .where(
          'conversationId',
          '==',
          conversationId
        )
        .onSnapshot(
          (snapshot) => {
            const next =
              snapshot.docs
                .map((doc) => ({
                  id: doc.id,
                  ...doc.data(),
                }))
                .filter(
                  (message) =>
                    !message.deletedForEveryone
                )
                .filter(
                  (message) =>
                    !deletedMessageIdsRef.current.has(
                      message.id
                    )
                )
                .sort((a, b) => {
                  const at =
                    a.createdAt?.toMillis
                      ? a.createdAt.toMillis()
                      : a.localCreatedAt || 0;

                  const bt =
                    b.createdAt?.toMillis
                      ? b.createdAt.toMillis()
                      : b.localCreatedAt || 0;

                  return at - bt;
                });

            setMessages(next);
          },
          (error) => {
            console.error(
              'Could not load messages:',
              error
            );
          }
        );

    return unsubscribe;
  }, [
    conversationId,
    deletionsLoaded,
  ]);
  /*
   * Read receipts: when a chat is opened, mark the unread messages of
   * the other person as read.
   */
  useEffect(() => {
    if (!deletionsLoaded) {
      return undefined;
    }

    if (!currentUser?.uid) {
      return undefined;
    }

    const unreadMessages =
      messages.filter(
        (message) =>
          message.senderId ===
          otherUser.uid &&
          !(
            message.readBy || []
          ).includes(
            currentUser.uid
          )
      );

    if (!unreadMessages.length) {
      return undefined;
    }

    const batch =
      db.batch();

    unreadMessages.forEach(
      (message) => {
        const messageRef =
          db
            .collection('messages')
            .doc(message.id);

        batch.update(
          messageRef,
          {
            readBy:
              firebase.firestore.FieldValue
                .arrayUnion(
                  currentUser.uid
                ),
          }
        );
      }
    );

    batch.commit().catch(
      (error) => {
        console.error(
          'Could not mark messages as read:',
          error
        );
      }
    );

    return undefined;
  }, [
    messages,
    currentUser?.uid,
    otherUser?.uid,
    deletionsLoaded,
  ]);
  useEffect(() => {
    if (
      !otherUser?.uid ||
      !currentUser?.uid
    ) {
      return undefined;
    }

    const statusRef =
      rtdb.ref(
        `status/${otherUser.uid}/isOnline`
      );

    const handleStatus =
      async (snapshot) => {
        const isOnline =
          snapshot.val() === true;

        setOtherUserOnline(
          isOnline
        );

        if (!isOnline) {
          return;
        }

        try {
          const snapshotMessages =
            await db
              .collection('messages')
              .where(
                'conversationId',
                '==',
                conversationId
              )
              .where(
                'senderId',
                '==',
                currentUser.uid
              )
              .get();

          const undelivered =
            snapshotMessages.docs.filter(
              (doc) => {
                const data =
                  doc.data();

                const deliveredTo =
                  data.deliveredTo || [];

                return !deliveredTo.includes(
                  otherUser.uid
                );
              }
            );

          if (!undelivered.length) {
            return;
          }

          const batch =
            db.batch();

          undelivered.forEach(
            (doc) => {
              batch.update(
                doc.ref,
                {
                  deliveredTo:
                    firebase.firestore.FieldValue
                      .arrayUnion(
                        otherUser.uid
                      ),
                }
              );
            }
          );

          await batch.commit();
        } catch (error) {
          console.error(
            'Could not mark messages as delivered:',
            error
          );
        }
      };

    statusRef.on(
      'value',
      handleStatus
    );

    return () => {
      statusRef.off(
        'value',
        handleStatus
      );
    };
  }, [
    otherUser?.uid,
    currentUser?.uid,
    conversationId,
  ]);

  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: 'smooth',
    });
  }, [
    messages.length,
  ]);

  /*
   * Close menus on a click outside.
   */
  useEffect(() => {
    const handleOutsideClick =
      (event) => {
        if (
          menuRef.current &&
          !menuRef.current.contains(
            event.target
          )
        ) {
          setShowMenu(false);
        }

        if (
          messageMenuRef.current &&
          !messageMenuRef.current.contains(
            event.target
          ) &&
          !event.target.closest(
            '.bubble'
          )
        ) {
          setMessageMenu(null);
        }
      };

    document.addEventListener(
      'mousedown',
      handleOutsideClick
    );

    return () => {
      document.removeEventListener(
        'mousedown',
        handleOutsideClick
      );
    };
  }, []);

  const isArchived =
    (
      conversationMeta?.archivedBy ||
      []
    ).includes(
      currentUser.uid
    );

  const isPinned =
    (
      conversationMeta?.pinnedBy ||
      []
    ).includes(
      currentUser.uid
    );

  const isMuted =
    (
      conversationMeta?.mutedBy ||
      []
    ).includes(
      currentUser.uid
    );

  /*
   * Send a message
   */
  /*
   * Send text + photo(s)
   */
  /*
   * Send text + photo(s)
   */
  /*
   * Send text + photo(s) + document
   */
  const sendMessageInternal =
    async () => {
      const text =
        draft.trim();

      const hasPhotos =
        selectedPhotos.length > 0;

      const hasFile =
        !!selectedFile;

      if (
        !text &&
        !hasPhotos &&
        !hasFile
      ) {
        return;
      }

      /*
       * SENDING A DOCUMENT
       */
      if (hasFile) {
        try {
          const conversationRef =
            db
              .collection(
                'conversations'
              )
              .doc(conversationId);

          const messageRef =
            db
              .collection('messages')
              .doc();

          const uploadResult =
            await uploadToCloudinary(
              selectedFile.file,
              'raw'
            );

          const batch =
            db.batch();

          batch.set(
            messageRef,
            {
              conversationId,

              type: 'file',

              fileUrl:
                uploadResult.url,

              fileName:
                selectedFile.file.name,

              fileSize:
                selectedFile.file.size,

              mimeType:
                selectedFile.file.type ||
                'application/octet-stream',

              mediaPublicId:
                uploadResult.publicId,

              text,

              uid:
                currentUser.uid,

              senderId:
                currentUser.uid,

              receiverId:
                otherUser.uid,

              recipientOnlineAtSend:
                otherUserOnline,

              userName:
                currentUser.displayName ||
                'CyberTalk user',

              photoURL:
                currentUser.photoURL ||
                '',

              createdAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            }
          );

          batch.set(
            conversationRef,
            {
              conversationId,

              participants: [
                currentUser.uid,
                otherUser.uid,
              ],

              lastMessage:
                `📎 ${selectedFile.file.name}`,

              lastSenderId:
                currentUser.uid,

              lastMessageAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              deletedFor:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),

              archivedBy:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),
            },
            {
              merge: true,
            }
          );

          await batch.commit();

          setSelectedFile(null);
          setDraft('');
          setReplyTo(null);
          setShowEmojiPicker(false);
          setShowGifPicker(false);

          return;
        } catch (error) {
          console.error(
            'The document could not be sent:',
            error
          );

          alert(
            `The document could not be sent.\n${error.code || ''}\n${error.message || error}`
          );

          return;
        }
      }

      const messageId =
        db
          .collection('messages')
          .doc().id;

      /*
       * SENDING PHOTOS
       */
      if (hasPhotos) {
        try {
          const conversationRef =
            db
              .collection(
                'conversations'
              )
              .doc(conversationId);

          const batch =
            db.batch();

          for (
            let index = 0;
            index <
            selectedPhotos.length;
            index += 1
          ) {
            const photo =
              selectedPhotos[index];

            const photoMessageId =
              db
                .collection(
                  'messages'
                )
                .doc().id;

            const uploadResult =
              await uploadToCloudinary(
                photo.file
              );

            const messageRef =
              db
                .collection('messages')
                .doc(photoMessageId);

            batch.set(
              messageRef,
              {
                conversationId,

                type: 'image',

                fileUrl:
                  uploadResult.url,

                fileName:
                  photo.file.name,

                fileSize:
                  photo.file.size,

                mimeType:
                  photo.file.type,

                mediaPublicId:
                  uploadResult.publicId,

                text:
                  index === 0
                    ? text
                    : '',

                uid:
                  currentUser.uid,

                senderId:
                  currentUser.uid,

                receiverId:
                  otherUser.uid,

                recipientOnlineAtSend:
                  otherUserOnline,

                userName:
                  currentUser.displayName ||
                  'CyberTalk user',

                photoURL:
                  currentUser.photoURL ||
                  '',

                createdAt:
                  firebase.firestore.FieldValue.serverTimestamp(),
              }
            );
          }

          batch.set(
            conversationRef,
            {
              conversationId,

              participants: [
                currentUser.uid,
                otherUser.uid,
              ],

              lastMessage:
                text
                  ? `📷 ${text}`
                  : '📷 Photo',

              lastSenderId:
                currentUser.uid,

              lastMessageAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              deletedFor:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),

              archivedBy:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),
            },
            {
              merge: true,
            }
          );

          await batch.commit();

          selectedPhotos.forEach(
            (photo) => {
              URL.revokeObjectURL(
                photo.previewUrl
              );
            }
          );

          setSelectedPhotos([]);
          setPreviewPhoto(null);
          setDraft('');
          setReplyTo(null);
          setShowEmojiPicker(false);
          setShowGifPicker(false);

          return;
        } catch (error) {
          console.error(
            'The photo could not be sent:',
            error
          );

          setDraft(text);

          alert(
            `The photo could not be sent.\n${error.code || ''}\n${error.message || error}`
          );

          return;
        }
      }

      /*
       * PLAIN TEXT MESSAGE
       */
      const optimisticMessage = {
        id:
          messageId,

        conversationId,

        text,

        type: 'text',

        uid:
          currentUser.uid,

        senderId:
          currentUser.uid,

        receiverId:
          otherUser.uid,

        recipientOnlineAtSend:
          otherUserOnline,

        pending:
          true,

        localCreatedAt:
          Date.now(),

        replyTo:
          replyTo
            ? {
              messageId:
                replyTo.id,

              senderId:
                replyTo.senderId ||
                replyTo.uid,

              senderName:
                replyTo.userName ||
                otherUser.displayName ||
                'User',

              text:
                getMessageText(
                  replyTo
                ),
            }
            : null,
      };

      setMessages(
        (current) => [
          ...current,
          optimisticMessage,
        ]
      );

      setDraft('');
      setReplyTo(null);
      setShowEmojiPicker(false);
      setShowGifPicker(false);

      try {
        const conversationRef =
          db
            .collection(
              'conversations'
            )
            .doc(conversationId);

        const messageRef =
          db
            .collection('messages')
            .doc(messageId);

        const batch =
          db.batch();

        batch.set(
          conversationRef,
          {
            conversationId,

            participants: [
              currentUser.uid,
              otherUser.uid,
            ],

            lastMessage:
              text,

            lastSenderId:
              currentUser.uid,

            lastMessageAt:
              firebase.firestore.FieldValue.serverTimestamp(),

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),

            deletedFor:
              firebase.firestore.FieldValue.arrayRemove(
                currentUser.uid
              ),

            archivedBy:
              firebase.firestore.FieldValue.arrayRemove(
                currentUser.uid
              ),
          },
          {
            merge: true,
          }
        );

        batch.set(
          messageRef,
          {
            conversationId,

            text,

            type: 'text',

            uid:
              currentUser.uid,

            senderId:
              currentUser.uid,

            receiverId:
              otherUser.uid,

            recipientOnlineAtSend:
              otherUserOnline,

            userName:
              currentUser.displayName ||
              'CyberTalk user',

            photoURL:
              currentUser.photoURL ||
              '',

            replyTo:
              optimisticMessage.replyTo,

            createdAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          }
        );

        await batch.commit();

        setMessages(
          (current) =>
            current.map(
              (message) =>
                message.id ===
                  messageId
                  ? {
                    ...message,
                    pending:
                      false,
                  }
                  : message
            )
        );
      } catch (error) {
        console.error(
          'The message could not be sent:',
          error
        );

        setMessages(
          (current) =>
            current.filter(
              (message) =>
                message.id !==
                messageId
            )
        );

        setDraft(text);

        alert(
          `The message could not be sent.\n${error.code || ''}\n${error.message || error}`
        );
      }
    };
  /*
   * Pick an emoji
   */
  const handleEmojiSelect =
    (emoji) => {
      setDraft(
        (current) =>
          `${current}${emoji}`
      );

      setShowEmojiPicker(
        false
      );
    };
  /*
   * Send a GIF
   */

  const sendGif =
    async (gif) => {
      setShowGifPicker(
        false
      );

      const messageId =
        db
          .collection(
            'messages'
          )
          .doc().id;

      setMessages(
        (current) => [
          ...current,
          {
            id: messageId,
            conversationId,
            type: 'gif',
            gifUrl: gif.url,
            text: '',
            uid:
              currentUser.uid,
            senderId:
              currentUser.uid,
            receiverId:
              otherUser.uid,

            recipientOnlineAtSend:
              otherUserOnline,

            pending:
              true,
            localCreatedAt:
              Date.now(),
          },
        ]
      );

      try {
        await ensureConversation();

        await db
          .collection(
            'conversations'
          )
          .doc(conversationId)
          .set(
            {
              lastMessage:
                'GIF',

              lastSenderId:
                currentUser.uid,

              lastMessageAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),

              deletedFor:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),

              archivedBy:
                firebase.firestore.FieldValue.arrayRemove(
                  currentUser.uid
                ),
            },
            {
              merge: true,
            }
          );

        await db
          .collection(
            'messages'
          )
          .doc(messageId)
          .set({
            conversationId,

            type: 'gif',

            gifUrl:
              gif.url,

            gifTitle:
              gif.title ||
              'GIF',

            text: '',

            uid:
              currentUser.uid,

            senderId:
              currentUser.uid,

            receiverId:
              otherUser.uid,

            recipientOnlineAtSend:
              otherUserOnline,

            userName:
              currentUser.displayName ||
              'CyberTalk user',

            photoURL:
              currentUser.photoURL ||
              '',

            createdAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          });

        setMessages(
          (current) =>
            current.map(
              (message) =>
                message.id ===
                  messageId
                  ? {
                    ...message,
                    pending:
                      false,
                  }
                  : message
            )
        );
      } catch (error) {
        console.error(
          'The GIF could not be sent:',
          error
        );

        setMessages(
          (current) =>
            current.filter(
              (message) =>
                message.id !==
                messageId
            )
        );
      }
    };

  /*
   * Pin / mute / archive
   */
  const toggleFlag =
    async (
      field,
      enabled
    ) => {
      try {
        await ensureConversation();

        await db
          .collection(
            'conversations'
          )
          .doc(conversationId)
          .set(
            {
              [field]:
                enabled
                  ? firebase.firestore.FieldValue.arrayUnion(
                    currentUser.uid
                  )
                  : firebase.firestore.FieldValue.arrayRemove(
                    currentUser.uid
                  ),

              updatedAt:
                firebase.firestore.FieldValue.serverTimestamp(),
            },
            {
              merge: true,
            }
          );

        setShowMenu(false);

        if (
          field ===
          'archivedBy' &&
          enabled
        ) {
          onCloseConversation?.();
        }
      } catch (error) {
        console.error(
          'The chat setting could not be changed:',
          error
        );
      }
    };

  /*
   * Remove the chat for me only.
   */
  const deleteConversationForMe =
    async () => {
      try {
        await ensureConversation();

        await db
          .collection(
            'conversations'
          )
          .doc(conversationId)
          .set(
            {
              deletedFor:
                firebase.firestore.FieldValue.arrayUnion(
                  currentUser.uid
                ),
            },
            {
              merge: true,
            }
          );

        setShowMenu(false);

        onCloseConversation?.();
      } catch (error) {
        console.error(
          'The chat could not be deleted:',
          error
        );
      }
    };

  /*
   * Delete the message for me only.
   */
  const deleteMessageForMe =
    async (message) => {
      try {
        const deletionId =
          `${message.id}_${currentUser.uid}`;

        await db
          .collection(
            'messageDeletions'
          )
          .doc(deletionId)
          .set({
            messageId:
              message.id,

            conversationId,

            uid:
              currentUser.uid,

            createdAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          });

        setMessages(
          (current) =>
            current.filter(
              (item) =>
                item.id !==
                message.id
            )
        );

        setMessageMenu(
          null
        );
      } catch (error) {
        console.error(
          'The message could not be deleted for me:',
          error
        );
      }
    };

  /*
   * Delete my own message for everyone.
   */
  const deleteMessageForEveryone =
    async (message) => {
      const sender =
        message.senderId ||
        message.uid;

      if (
        sender !==
        currentUser.uid
      ) {
        return;
      }

      try {
        await db
          .collection('messages')
          .doc(message.id)
          .update({
            deletedForEveryone:
              true,

            deletedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          });

        setMessages(
          (current) =>
            current.filter(
              (item) =>
                item.id !==
                message.id
            )
        );

        setMessageMenu(
          null
        );
      } catch (error) {
        console.error(
          'The message could not be deleted for everyone:',
          error
        );
      }
    };

  /*
   * Reactions: for now a map on the message document.
   */
  /*
   * Message reactions
   */
  const handleReaction =
    async (
      message,
      emoji
    ) => {
      if (reactionLoading) {
        return;
      }

      setReactionLoading(true);

      try {
        const messageRef =
          db
            .collection('messages')
            .doc(message.id);

        const currentReactions =
          message.reactions || {};

        const currentReaction =
          currentReactions[
          currentUser.uid
          ];

        const nextReactions = {
          ...currentReactions,
        };

        if (
          currentReaction === emoji
        ) {
          delete nextReactions[
            currentUser.uid
          ];
        } else {
          nextReactions[
            currentUser.uid
          ] = emoji;
        }

        await messageRef.update({
          reactions:
            nextReactions,
        });

        setMessages(
          (current) =>
            current.map(
              (item) =>
                item.id === message.id
                  ? {
                    ...item,
                    reactions:
                      nextReactions,
                  }
                  : item
            )
        );

        setMessageMenu(null);
      } catch (error) {
        console.error(
          'The reaction could not be saved:',
          error
        );

        alert(
          `The reaction could not be saved:\n${error.code || ''
          }\n${error.message ||
          error
          }`
        );
      } finally {
        setReactionLoading(false);
      }
    };
  /*
   * Clipboard
   */
  const copyMessage =
    async (message) => {
      const value =
        getMessageText(
          message
        );

      if (!value) {
        return;
      }

      try {
        await navigator.clipboard.writeText(
          value
        );
      } catch (error) {
        console.error(
          'The message could not be copied:',
          error
        );
      }

      setMessageMenu(
        null
      );
    };

  /*
   * Reply
   */
  const startReply =
    (message) => {
      setReplyTo(
        message
      );

      setMessageMenu(
        null
      );

      setShowEmojiPicker(
        false
      );

      setShowGifPicker(
        false
      );
    };

  /*
   * Put the message into edit mode.
   */
  const startEdit =
    (message) => {
      const editableTypes = [
        'text',
        'image',
        'file',
      ];

      if (
        !editableTypes.includes(message.type) ||
        (message.senderId || message.uid) !==
        currentUser.uid
      ) {
        return;
      }

      setEditingMessage({ ...message });
      setDraft(message.text || '');
      setReplyTo(null);
      setMessageMenu(null);
      setShowEmojiPicker(false);
      setShowGifPicker(false);
      setShowComposerTools(false);
      setSelectedPhotos([]);
      setSelectedFile(null);
    };

  /*
   * Save the edited message to Firestore.
   */
  const saveEditedMessage =
    async () => {
      if (
        !editingMessage ||
        editSaving
      ) {
        return;
      }

      const text =
        draft.trim();

      const originalText =
        (editingMessage.text || '').trim();

      // Do not send an update to Firestore if nothing changed.
      if (text === originalText) {
        setEditingMessage(null);
        setDraft('');
        return;
      }

      setEditSaving(true);

      try {
        await db
          .collection('messages')
          .doc(editingMessage.id)
          .update({
            text,
            editedAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          });

        setMessages(
          (current) =>
            current.map(
              (message) =>
                message.id ===
                  editingMessage.id
                  ? {
                    ...message,
                    text,
                    editedAt:
                      new Date(),
                  }
                  : message
            )
        );

        setEditingMessage(null);
        setDraft('');
        setShowEmojiPicker(false);
        setShowGifPicker(false);
      } catch (error) {
        console.error(
          'The message could not be edited:',
          error
        );

        alert(
          `The message could not be edited.\n${error.code || ''}\n${error.message || error}`
        );
      } finally {
        setEditSaving(false);
      }
    };

  /*
   * Open the forward window.
   */
  const openForward =
    async (message) => {
      setForwardMessage(
        message
      );

      setMessageMenu(
        null
      );

      setForwardLoading(
        true
      );

      try {
        const snapshot =
          await db
            .collection('conversations')
            .where(
              'participants',
              'array-contains',
              currentUser.uid
            )
            .get();

        const contactedUserIds =
          new Set();

        snapshot.docs.forEach(
          (doc) => {
            const data =
              doc.data();

            const participants =
              data.participants || [];

            participants.forEach(
              (uid) => {
                if (
                  uid !==
                  currentUser.uid
                ) {
                  contactedUserIds.add(
                    uid
                  );
                }
              }
            );
          }
        );

        contactedUserIds.delete(
          otherUser.uid
        );

        const userResults =
          await Promise.all(
            Array.from(
              contactedUserIds
            ).map(
              async (uid) => {
                const userSnapshot =
                  await db
                    .collection('users')
                    .doc(uid)
                    .get();

                if (
                  !userSnapshot.exists
                ) {
                  return null;
                }

                return {
                  uid:
                    userSnapshot.id,
                  ...userSnapshot.data(),
                };
              }
            )
          );

        setUsersForForward(
          userResults.filter(
            Boolean
          )
        );
      } catch (error) {
        console.error(
          'Could not load users to forward to:',
          error
        );

        setUsersForForward(
          []
        );
      } finally {
        setForwardLoading(
          false
        );
      }
    };

  /*
   * Forward the message to somebody else.
   */
  /*
   * Forward the message to somebody else.
   */
  const forwardToUser =
    async (targetUser) => {
      if (!forwardMessage) {
        return;
      }

      const targetConversationId =
        getConversationId(
          currentUser.uid,
          targetUser.uid
        );

      const targetConversationRef =
        db
          .collection(
            'conversations'
          )
          .doc(
            targetConversationId
          );

      const targetMessageRef =
        db
          .collection('messages')
          .doc();

      try {
        const batch =
          db.batch();

        batch.set(
          targetConversationRef,
          {
            conversationId:
              targetConversationId,

            participants: [
              currentUser.uid,
              targetUser.uid,
            ],

            lastMessage:
              `↗ ${getMessageText(
                forwardMessage
              )}`,

            lastSenderId:
              currentUser.uid,

            lastMessageAt:
              firebase.firestore.FieldValue.serverTimestamp(),

            updatedAt:
              firebase.firestore.FieldValue.serverTimestamp(),

            deletedFor:
              firebase.firestore.FieldValue.arrayRemove(
                currentUser.uid
              ),

            archivedBy:
              firebase.firestore.FieldValue.arrayRemove(
                currentUser.uid
              ),
          },
          {
            merge: true,
          }
        );

        batch.set(
          targetMessageRef,
          {
            conversationId:
              targetConversationId,

            type:
              'forward',

            text:
              forwardMessage.text ||
              getMessageText(
                forwardMessage
              ),

            forwardedFrom: {
              messageId:
                forwardMessage.id,

              conversationId,

              senderId:
                forwardMessage.senderId ||
                forwardMessage.uid,

              senderName:
                forwardMessage.userName ||
                otherUser.displayName ||
                'User',

              originalType:
                forwardMessage.type ||
                'text',

              originalGifUrl:
                forwardMessage.gifUrl ||
                '',
            },

            uid:
              currentUser.uid,

            senderId:
              currentUser.uid,

            receiverId:
              targetUser.uid,

            recipientOnlineAtSend:
              otherUserOnline,

            userName:
              currentUser.displayName ||
              'CyberTalk user',

            photoURL:
              currentUser.photoURL ||
              '',

            createdAt:
              firebase.firestore.FieldValue.serverTimestamp(),
          }
        );

        await batch.commit();

        setForwardMessage(null);

        setUsersForForward([]);

      } catch (error) {
        console.error(
          'The message could not be forwarded:',
          error
        );

        alert(
          `The message could not be forwarded:\n${error.code || ''
          }\n${error.message ||
          error
          }`
        );
      }
    };
  /*
   * Keep the message menu inside the screen.
   */
  const openMessageMenu =
    (
      event,
      message
    ) => {
      event.stopPropagation();

      const rect =
        event.currentTarget.getBoundingClientRect();

      const menuWidth =
        210;

      const menuHeight =
        260;

      const gap = 8;

      const maxLeft =
        window.innerWidth -
        menuWidth -
        12;

      const desiredLeft =
        (
          message.senderId ||
          message.uid
        ) ===
          currentUser.uid
          ? rect.right -
          menuWidth
          : rect.left;

      const left =
        Math.max(
          12,
          Math.min(
            desiredLeft,
            maxLeft
          )
        );

      const desiredTop =
        rect.bottom +
        gap;

      const top =
        desiredTop +
          menuHeight >
          window.innerHeight
          ? Math.max(
            12,
            rect.top -
            menuHeight -
            gap
          )
          : desiredTop;

      setMessageMenu({
        id:
          message.id,

        top,

        left,
      });
    };

  /*
   * If one user action produces two submit events, do not send the
   * same message twice.
   */
  const sendMessage =
    async (event) => {
      event.preventDefault();

      if (editingMessage) {
        await saveEditedMessage();
        return;
      }

      if (sendingRef.current) {
        return;
      }

      sendingRef.current = true;

      try {
        await sendMessageInternal();
      } finally {
        sendingRef.current = false;
      }
    };

  return (

    <div className="conversation">

      <header className="conversation-header">

        <button
          type="button"
          className="conversation-person profile-trigger"
          onClick={() =>
            onViewProfile?.()
          }
          title="View profile"
        >
          <Avatar
            user={otherUser}
          />

          <div>
            <strong>
              {otherUser.displayName ||
                'CyberTalk user'}
            </strong>

            <span>
              @{otherUser.username ||
                ''}
            </span>
          </div>
        </button>

        <div className="conversation-actions">

          <div
            className="conversation-menu-wrap"
            ref={menuRef}
          >
            <button
              type="button"
              className="icon-btn"
              aria-expanded={
                showMenu
              }
              onClick={() =>
                setShowMenu(
                  (value) =>
                    !value
                )
              }
            >
              •••
            </button>

            {showMenu && (
              <div className="conversation-menu conversation-menu-rich">

                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(
                      false
                    );

                    onViewProfile?.();
                  }}
                >
                  View profile
                </button>

                <button
                  type="button"
                  onClick={() =>
                    toggleFlag(
                      'pinnedBy',
                      !isPinned
                    )
                  }
                >
                  {isPinned
                    ? 'Unpin chat'
                    : 'Pin chat'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    toggleFlag(
                      'mutedBy',
                      !isMuted
                    )
                  }
                >
                  {isMuted
                    ? 'Unmute chat'
                    : 'Mute chat'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    toggleFlag(
                      'archivedBy',
                      !isArchived
                    )
                  }
                >
                  {isArchived
                    ? 'Remove from archive'
                    : 'Archive chat'}
                </button>

                <button
                  type="button"
                  className="danger-menu-item"
                  onClick={
                    deleteConversationForMe
                  }
                >
                  Delete chat for me
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(
                      false
                    );

                    onCloseConversation?.();
                  }}
                >
                  Close chat
                </button>

              </div>
            )}
          </div>

        </div>
      </header>

      <div className="messages">

        {!messages.length ? (
          <div className="conversation-empty">

            <div className="big-lock">
              🔒
            </div>

            <h2>
              Send the first message
            </h2>

            <p>
              Start the conversation with{' '}
                {otherUser.displayName || 'User'}.
            </p>

          </div>
        ) : (
          messages.map(
            (message) => {
              const mine =
                (
                  message.senderId ||
                  message.uid
                ) ===
                currentUser.uid;

              const active =
                messageMenu?.id ===
                message.id;

              const formattedTime =
                message.pending
                  ? ''
                  : formatMessageTime(
                    message.createdAt
                  );

              return (
                <div
                  key={
                    message.id
                  }
                  className="message-bubble-wrap"
                >

                  <MessageBubble
                    message={{
                      ...message,
                      formattedTime,
                    }}
                    mine={mine}
                    active={active}
                    currentUser={currentUser}
                    otherUserOnline={otherUserOnline}
                    otherUser={otherUser}
                    onOpenMenu={openMessageMenu}
                  />

                  {active && (
                    <div
                      ref={
                        messageMenuRef
                      }
                      className="message-actions-menu"
                      style={{
                        position:
                          'fixed',

                        top:
                          messageMenu.top,

                        left:
                          messageMenu.left,

                        zIndex:
                          9999,
                      }}
                    >
                      <MessageActions
                        message={
                          message
                        }

                        mine={
                          mine
                        }

                        onReply={
                          startReply
                        }

                        onForward={
                          openForward
                        }

                        onCopy={
                          copyMessage
                        }

                        onEdit={
                          startEdit
                        }

                        onReaction={
                          handleReaction
                        }

                        onDeleteForMe={
                          deleteMessageForMe
                        }

                        onDeleteForEveryone={
                          deleteMessageForEveryone
                        }
                      />
                    </div>
                  )}

                </div>
              );
            }
          )
        )}

        <div
          ref={endRef}
        />
      </div>

      <form
        className="composer"
        onSubmit={
          sendMessage
        }
      >
        {editingMessage && (
          <div
            className="edit-composer-strip"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              margin: '0 12px 10px',
              padding: '10px 12px',
              borderRadius: '14px',
              background: 'rgba(59, 130, 246, 0.12)',
              border: '1px solid rgba(96, 165, 250, 0.28)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            }}
          >
            <div
              style={{
                width: '34px',
                height: '34px',
                flex: '0 0 34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '10px',
                background: 'rgba(59,130,246,0.18)',
                fontSize: '17px',
              }}
            >
              {editingMessage.type === 'image'
                ? '📷'
                : editingMessage.type === 'file'
                  ? '📎'
                  : '✎'}
            </div>

            <div
              style={{
                minWidth: 0,
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              <strong
                style={{
                  fontSize: '12px',
                  color: '#60a5fa',
                  letterSpacing: '0.2px',
                }}
              >
                {editingMessage.type === 'text'
                  ? 'Editing message'
                  : 'Editing caption'}
              </strong>
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: '13px',
                  opacity: 0.78,
                }}
              >
                {editingMessage.type === 'file'
                  ? editingMessage.fileName || 'Document'
                  : editingMessage.type === 'image'
                    ? (editingMessage.text || 'No caption')
                    : (editingMessage.text || 'Message')}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingMessage(null);
                setDraft('');
                setEditSaving(false);
              }}
              aria-label="Cancel editing"
              style={{
                width: '30px',
                height: '30px',
                border: 0,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.08)',
                color: 'inherit',
                cursor: 'pointer',
                fontSize: '18px',
                lineHeight: 1,
              }}
            >
              ×
            </button>
          </div>
        )}

        {!editingMessage && selectedFile && (
          <div className="file-composer-strip">
            <div className="file-composer-item">
              <span className="file-composer-icon">
                📄
              </span>

              <div className="file-composer-info">
                <strong>
                  {selectedFile.file.name}
                </strong>

                <small>
                  {Math.round(
                    selectedFile.file.size /
                    1024
                  )}{' '}
                  KB
                </small>
              </div>

              <button
                type="button"
                className="file-composer-remove"
                onClick={() =>
                  setSelectedFile(null)
                }
              >
                ×
              </button>
            </div>
          </div>
        )}
        {!editingMessage && selectedPhotos.length > 0 && (
          <div className="photo-composer-strip">
            {selectedPhotos.map(
              (photo) => (
                <div
                  key={photo.id}
                  className="photo-composer-item"
                >
                  <button
                    type="button"
                    className="photo-composer-thumb"
                    onClick={() =>
                      setPreviewPhoto(
                        photo
                      )
                    }
                  >
                    <img
                      src={
                        photo.previewUrl
                      }
                      alt="Chosen for sending"
                    />
                  </button>

                  <button
                    type="button"
                    className="photo-composer-remove"
                    onClick={() => {
                      URL.revokeObjectURL(
                        photo.previewUrl
                      );

                      setSelectedPhotos(
                        (current) =>
                          current.filter(
                            (item) =>
                              item.id !==
                              photo.id
                          )
                      );

                      if (
                        previewPhoto?.id ===
                        photo.id
                      ) {
                        setPreviewPhoto(
                          null
                        );
                      }
                    }}
                  >
                    ×
                  </button>
                </div>
              )
            )}
          </div>
        )}
        {previewPhoto && (
          <div
            className="photo-preview-modal"
            onClick={() =>
              setPreviewPhoto(null)
            }
          >
            <button
              type="button"
              className="photo-preview-close"
              onClick={(event) => {
                event.stopPropagation();
                setPreviewPhoto(null);
              }}
            >
              ×
            </button>

            <img
              src={previewPhoto.previewUrl}
              alt="Preview before sending"
              onClick={(event) =>
                event.stopPropagation()
              }
            />
          </div>
        )}
        {replyTo && (
          <div className="reply-composer">

            <div>
              <strong>
                {replyTo.userName ||
                  otherUser.displayName ||
                  'User'}
              </strong>

              <span>
                {getMessageText(
                  replyTo
                )}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                setReplyTo(
                  null
                )
              }
              aria-label="Close reply"
            >
              ×
            </button>

          </div>
        )}

        {showEmojiPicker && (
          <EmojiPicker
            onSelect={
              handleEmojiSelect
            }
            onClose={() =>
              setShowEmojiPicker(
                false
              )
            }
          />
        )}

        {showGifPicker && (
          <GifPicker
            onSelect={
              sendGif
            }
            onClose={() =>
              setShowGifPicker(
                false
              )
            }
          />
        )}

        <div
          className="composer-main"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            width: '100%',
            flexWrap: 'nowrap',
          }}
        >

          <div className="composer-actions">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file =
                  event.target.files?.[0];

                if (!file) {
                  return;
                }

                const allowedTypes = [
                  'image/jpeg',
                  'image/png',
                  'image/webp',
                  'image/gif',
                ];

                if (
                  !allowedTypes.includes(
                    file.type
                  )
                ) {
                  alert(
                    'You can choose JPG, PNG, WEBP or GIF files only.'
                  );

                  event.target.value = '';
                  return;
                }

                if (
                  file.size >
                  10 * 1024 * 1024
                ) {
                  alert(
                    'A photo can be at most 10 MB.'
                  );

                  event.target.value = '';
                  return;
                }

                const previewUrl = URL.createObjectURL(file);
                const photo = {
                  id: Date.now(),
                  file,
                  previewUrl,
                };

                setSelectedPhotos((current) => [
                  ...current,
                  photo,
                ]);

                event.target.value = '';
              }}
            />

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar,.7z"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file =
                  event.target.files?.[0];

                if (!file) {
                  return;
                }

                if (
                  file.size >
                  25 * 1024 * 1024
                ) {
                  alert(
                    'A document can be at most 25 MB.'
                  );

                  event.target.value = '';
                  return;
                }

                setSelectedFile({
                  id: Date.now(),
                  file,
                });

                event.target.value = '';
              }}
            />

            {!editingMessage && (
              <button
                type="button"
                className="composer-plus-btn"
                aria-label="Attachments"
                aria-expanded={showComposerTools}
                onClick={() => {
                  setShowComposerTools(
                    (value) => !value
                  );

                  setShowEmojiPicker(false);
                  setShowGifPicker(false);
                }}
              >
                +
              </button>
            )}

            {!editingMessage && showComposerTools && (

              <ComposerTools
                onEmoji={() => {
                  setShowEmojiPicker(true);
                  setShowGifPicker(false);
                }}
                onGif={() => {
                  setShowGifPicker(true);
                  setShowEmojiPicker(false);
                }}
                onPhoto={() => {
                  photoInputRef.current?.click();
                }}
                onDocument={() => {
                  fileInputRef.current?.click();
                }}
                onClose={() => {
                  setShowComposerTools(false);
                }}
              />

            )}

          </div>

          <input
            value={draft}
            onChange={(event) =>
              setDraft(
                event.target.value
              )
            }
            placeholder={
              editingMessage
                ? editingMessage.type === 'text'
                  ? 'Edit message...'
                  : 'Add or edit a caption...'
                : replyTo
                  ? 'Write your reply...'
                  : 'Write a message...'
            }
            style={{
              flex: '1 1 auto',
              minWidth: 0,
            }}
          />

          <button
            type="submit"
            className="send-btn"
            disabled={
              editSaving ||
              (!editingMessage &&
                !draft.trim() &&
                selectedPhotos.length === 0 &&
                !selectedFile)
            }
            style={{
              flex: '0 0 auto',
            }}
          >
            {editingMessage ? '✓' : '➤'}
          </button>

        </div>

      </form>

      {forwardMessage && (
        <div
          className="forward-overlay"
          onClick={() =>
            setForwardMessage(
              null
            )
          }
        >
          <div
            className="forward-panel"
            onClick={(event) =>
              event.stopPropagation()
            }
          >

            <div className="forward-header">
              <div>
                <strong>
                  Forward message
                </strong>

                <span>
                  Who do you want to send it to?
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setForwardMessage(
                    null
                  )
                }
              >
                ×
              </button>
            </div>

            {forwardLoading ? (
              <div className="forward-state">
                Loading users...
              </div>
            ) : !usersForForward.length ? (
              <div className="forward-state">
                There is no other user to forward to.
              </div>
            ) : (
              <div className="forward-users">

                {usersForForward.map(
                  (user) => (
                    <button
                      key={
                        user.uid
                      }
                      type="button"
                      className="forward-user"
                      onClick={() =>
                        forwardToUser(
                          user
                        )
                      }
                    >
                      <Avatar
                        user={user}
                      />

                      <div>
                        <strong>
                          {user.displayName ||
                            'CyberTalk user'}
                        </strong>

                        <span>
                          @{user.username ||
                            'user'}
                        </span>
                      </div>
                    </button>
                  )
                )}

              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
