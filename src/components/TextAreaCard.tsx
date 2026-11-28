type Props = { text: string; onChange: (v: string) => void; editing: boolean };

export default function TextAreaCard({ text, onChange, editing }: Props) {
  return (
    <section className="viz-card text-card" style={{ gridColumn: 'span 12' }}>
      <header className="viz-head">
        {editing && <span className="viz-grip" aria-hidden>⠿</span>}
        <span className="viz-title">Text area</span>
        <span className="text-card-hint">{editing ? 'editable' : 'read only'}</span>
      </header>
      <div className="viz-body">
        {editing ? (
          <textarea
            className="page-text"
            value={text}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Type questions, thresholds or notes for this page…"
          />
        ) : (
          <div className="page-text page-text-read">{text || ' '}</div>
        )}
      </div>
    </section>
  );
}
