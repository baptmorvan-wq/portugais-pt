/** Mise en forme minimale : **gras** et retours à la ligne. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => (
        <p key={i} style={{ margin: '0 0 6px' }}>
          {line
            .replace(/^\s*[*-]\s+/, '• ')
            .split(/(\*\*[^*]+\*\*)/)
            .map((part, j) => (part.startsWith('**') && part.endsWith('**') ? <b key={j}>{part.slice(2, -2)}</b> : <span key={j}>{part.replace(/\*/g, '')}</span>))}
        </p>
      ))}
    </>
  )
}
