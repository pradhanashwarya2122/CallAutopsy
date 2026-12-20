import { Component } from 'react';

// Catches any render/lifecycle error in the subtree and shows a friendly
// fallback with a "Try again" button. Without this, a single crash blanks
// the whole app to white.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(err) {
    return { err };
  }
  componentDidCatch(err, info) {
    console.error('[ErrorBoundary]', err, info?.componentStack);
  }
  reset = () => this.setState({ err: null });
  reload = () => window.location.reload();
  goHome = () => { window.location.href = '/'; };

  render() {
    if (!this.state.err) return this.props.children;
    const msg = this.state.err?.message ?? String(this.state.err);
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#f5f5f7',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          fontFamily: 'var(--sans)',
          color: '#1d1d1f',
        }}
      >
        <div
          style={{
            maxWidth: 560,
            background: '#ffffff',
            border: 0,
            borderRadius: 20,
            padding: '28px 30px',
            boxShadow: '0 18px 44px rgba(0,0,0,.08)',
          }}
        >
          <p
            style={{
              fontFamily: 'var(--display)',
              fontSize: 12,
              letterSpacing: '.22em',
              textTransform: 'uppercase',
              color: '#d70015',
              margin: 0,
            }}
          >
            Case File · Runtime Error
          </p>
          <h1
            style={{
              fontFamily: 'var(--display)',
              fontWeight: 500,
              fontSize: 36,
              letterSpacing: '-.02em',
              margin: '8px 0 12px',
            }}
          >
            Something misfired.
          </h1>
          <p style={{ fontSize: 13, lineHeight: 1.55, color: '#6e6e73', margin: '0 0 14px' }}>
            The page tripped over an error mid-render. Nothing else is broken — you can retry, reload, or head back
            to the landing page.
          </p>
          <pre
            style={{
              background: '#fdecee',
              border: '1px solid #f3c3bc',
              borderRadius: 980,
              padding: '10px 12px',
              fontSize: 11,
              lineHeight: 1.5,
              color: '#7d2419',
              overflow: 'auto',
              margin: '0 0 18px',
              maxHeight: 200,
              whiteSpace: 'pre-wrap',
            }}
          >
            {msg}
          </pre>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              onClick={this.reset}
              style={{
                border: 0,
                background: '#0071e3',
                color: '#fff',
                padding: '9px 18px',
                borderRadius: 980,
                fontFamily: 'var(--display)',
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            <button
              onClick={this.reload}
              style={{
                border: 0,
                background: 'rgba(0,0,0,0.05)',
                color: '#1d1d1f',
                padding: '9px 18px',
                borderRadius: 980,
                fontFamily: 'var(--display)',
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              Reload page
            </button>
            <button
              onClick={this.goHome}
              style={{
                border: 0,
                background: 'rgba(0,0,0,0.05)',
                color: '#1d1d1f',
                padding: '9px 18px',
                borderRadius: 980,
                fontFamily: 'var(--display)',
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              Go to home page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
