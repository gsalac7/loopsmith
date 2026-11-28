import { Component, type ReactNode } from "react";

/** Last line of defence: if any part of the UI crashes, show a way out instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <h1>Something went wrong 😬</h1>
        <p>Your work is autosaved. Try again first; if it keeps happening, start a fresh idea (saved ideas in the Idea bank are kept).</p>
        <pre>{this.state.error.message}</pre>
        <div className="crash-actions">
          <button className="btn primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <button className="btn" onClick={() => { localStorage.removeItem("loopsmith:project:v1"); location.reload(); }}>Start a fresh idea</button>
        </div>
      </div>
    );
  }
}
