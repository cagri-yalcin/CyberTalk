import React from 'react';
import { auth, firebase } from '../../services/firebase';

export default function SignIn() {
  const signIn = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await auth.signInWithPopup(provider);
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-row">
          <div className="brand-mark">CT</div>
          <div>
            <div className="brand-name">CyberTalk</div>
            <div className="brand-subtitle">Secure communication platform</div>
          </div>
        </div>

        <div className="eyebrow">◈ PRIVACY BY DESIGN</div>
        <h1>Talk to the people you care about.</h1>
        <p className="auth-copy">
          CyberTalk is built for secure communication in real time.
        </p>

        <button className="google-btn" onClick={signIn}>
          <span className="google-icon">G</span>
          Continue with Google
        </button>

        <div className="auth-foot">CyberTalk MVP · Secure Communication Platform</div>
      </section>
    </main>
  );
}
