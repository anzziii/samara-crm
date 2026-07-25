export default function Loading() {
  return (
    <main className="page-content" id="main-content" aria-busy="true" aria-label="Loading page">
      <div className="loading-heading skeleton" />
      <div className="loading-metrics">
        {Array.from({ length: 4 }, (_, index) => <div className="loading-card skeleton" key={index} />)}
      </div>
      <div className="loading-panel skeleton" />
    </main>
  );
}
