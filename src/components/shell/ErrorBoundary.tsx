import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/** Shows boot/render errors instead of a blank white window. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("DreamCatcher render error", error, info.componentStack);
    void import("@/domain/crash/client").then((m) =>
      m.appendCrash(
        `${error.name}: ${error.message}\n${error.stack ?? ""}\n${info.componentStack ?? ""}`,
      ),
    );
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: "100vh",
            padding: "2rem",
            fontFamily: "system-ui, sans-serif",
            background: "var(--dc-surface, var(--background, #fff))",
            color: "var(--dc-ink, var(--foreground, #1a1a1a))",
          }}
        >
          <h1 style={{ fontSize: "1.25rem", marginBottom: "0.5rem" }}>
            DreamCatcher failed to load
          </h1>
          <p style={{ opacity: 0.8, marginBottom: "1rem" }}>
            Something went wrong while rendering. Details:
          </p>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              background: "var(--dc-panel-solid, var(--dc-surface, #fff))",
              border: "1px solid var(--dc-border, #e8e0ef)",
              color: "var(--dc-ink, var(--foreground, #1a1a1a))",
              borderRadius: 8,
              padding: "1rem",
              fontSize: 12,
            }}
          >
            {this.state.error.message}
            {"\n\n"}
            {this.state.error.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}
