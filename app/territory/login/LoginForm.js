'use client';

import { useState } from 'react';

const fontStack = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

export default function LoginForm({ nextPath, errorMessage }) {
  const [pending, setPending] = useState(false);

  return (
    <main style={{
      minHeight: '100vh',
      boxSizing: 'border-box',
      background: '#004DE1',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '16px',
      fontFamily: fontStack,
    }}>
      <div style={{
        maxWidth: '420px',
        width: '100%',
        background: 'white',
        borderTop: '6px solid #FF8200',
        padding: '28px 28px 24px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
          <img src="/cwp-logo.png" alt="College Works" style={{ width: '72px', height: '72px' }} />
        </div>

        <h1 style={{
          color: '#000000',
          fontSize: '32px',
          fontWeight: '800',
          margin: '0 0 8px',
          letterSpacing: '-1px',
          lineHeight: '1.05',
        }}>
          Territory Planner.
        </h1>
        <p style={{
          color: '#6b7280',
          fontSize: '14px',
          lineHeight: '1.5',
          margin: '0 0 20px',
        }}>
          Private access for College Works Painting territory planning.
        </p>

        <form
          method="POST"
          action="/api/territory/login"
          onSubmit={() => setPending(true)}
        >
          <input type="hidden" name="next" value={nextPath} />

          <label htmlFor="territory-username" style={{
            display: 'block',
            fontSize: '11px',
            fontWeight: '800',
            color: '#004DE1',
            marginBottom: '10px',
            textTransform: 'uppercase',
            letterSpacing: '2px',
          }}>
            Username or email
          </label>
          <input
            id="territory-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck="false"
            required
            maxLength={320}
            style={{
              width: '100%',
              padding: '16px 18px',
              border: '2px solid #DBE2E9',
              fontSize: '16px',
              fontFamily: 'inherit',
              fontWeight: '500',
              color: '#000000',
              background: 'white',
              outline: 'none',
              boxSizing: 'border-box',
              marginBottom: '18px',
            }}
          />

          <label htmlFor="territory-password" style={{
            display: 'block',
            fontSize: '11px',
            fontWeight: '800',
            color: '#004DE1',
            marginBottom: '10px',
            textTransform: 'uppercase',
            letterSpacing: '2px',
          }}>
            Password
          </label>
          <input
            id="territory-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={1024}
            style={{
              width: '100%',
              padding: '16px 18px',
              border: '2px solid #DBE2E9',
              fontSize: '16px',
              fontFamily: 'inherit',
              fontWeight: '500',
              color: '#000000',
              background: 'white',
              outline: 'none',
              boxSizing: 'border-box',
              marginBottom: '18px',
            }}
          />

          <button
            type="submit"
            aria-busy={pending}
            style={{
              width: '100%',
              padding: '16px',
              background: pending ? '#9ca3af' : '#FF8200',
              color: 'white',
              border: 'none',
              fontSize: '14px',
              fontWeight: '800',
              cursor: pending ? 'wait' : 'pointer',
              fontFamily: 'inherit',
              letterSpacing: '2px',
              textTransform: 'uppercase',
            }}
          >
            {pending ? 'Checking...' : 'Sign in'}
          </button>
        </form>

        {errorMessage ? (
          <div role="alert" style={{
            marginTop: '16px',
            padding: '12px',
            background: '#fef2f2',
            border: '2px solid #CA3A57',
            color: '#991b1b',
            fontSize: '13px',
            fontWeight: '500',
            lineHeight: '1.45',
          }}>
            {errorMessage}
          </div>
        ) : null}

        <div style={{
          marginTop: '24px',
          textAlign: 'center',
          fontSize: '11px',
          color: '#9ca3af',
          letterSpacing: '3px',
          textTransform: 'uppercase',
          fontWeight: '700',
        }}>
          Success is in session.
        </div>
      </div>
    </main>
  );
}
