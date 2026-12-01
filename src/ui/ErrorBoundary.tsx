import { Component, type ReactNode } from 'react';

/** Keeps one broken screen from blanking the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { err?: Error }> {
  state: { err?: Error } = {};
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="card" style={{ marginTop: 20 }}><b>Something went wrong on this screen.</b>
      <div className="mute small" style={{ margin: '6px 0 12px' }}>{this.state.err.message}</div>
      <button className="primary" onClick={() => this.setState({ err: undefined })}>Try again</button></div>;
  }
}
