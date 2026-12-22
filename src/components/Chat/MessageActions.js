import React from 'react';

const QUICK_REACTIONS = [
    '❤️',
    '👍',
    '😂',
    '😮',
    '😢',
    '🙏',
];

export default function MessageActions({
    message,
    mine,
    onReply,
    onForward,
    onCopy,
    onEdit,
    onDeleteForMe,
    onDeleteForEveryone,
    onReaction,
}) {
    return (
        <div className="message-actions-menu">
            <div className="message-quick-reactions">
                {QUICK_REACTIONS.map(
                    (emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            className="quick-reaction-btn"
                            title={`React with ${emoji}`}
                            onClick={() =>
                                onReaction(
                                    message,
                                    emoji
                                )
                            }
                        >
                            {emoji}
                        </button>
                    )
                )}
            </div>

            <button
                type="button"
                onClick={() =>
                    onReply(message)
                }
            >
                ↩ Reply
            </button>

            <button
                type="button"
                onClick={() =>
                    onForward(message)
                }
            >
                ↗ Forward
            </button>

            <button
                type="button"
                onClick={() =>
                    onCopy(message)
                }
            >
                ⧉ Copy
            </button>

            {mine && ['text', 'image', 'file'].includes(message.type) && (
                <button
                    type="button"
                    className="edit-menu-item"
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                        event.stopPropagation();
                        onEdit(message);
                    }}
                >
                    {message.type === 'text'
                        ? '✎ Edit'
                        : '✎ Edit caption'}
                </button>
            )}

            <button
                type="button"
                onClick={() =>
                    onReaction(
                        message,
                        '❤️'
                    )
                }
            >
                ❤️ React
            </button>

            <button
                type="button"
                onClick={() =>
                    onDeleteForMe(
                        message
                    )
                }
            >
                Delete for me
            </button>

            {mine && (
                <button
                    type="button"
                    className="danger-menu-item"
                    onClick={() =>
                        onDeleteForEveryone(
                            message
                        )
                    }
                >
                    Delete for everyone
                </button>
            )}
        </div>
    );
}