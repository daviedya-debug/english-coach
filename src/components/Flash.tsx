import { useEffect, useRef, useState } from 'react';

/** Renders messages sent with flash(). Mount once, near the root. */
export default function Flash() {
  const [msg, setMsg] = useState<{ id: number; text: string } | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      setMsg({ id: ++n, text: String((e as CustomEvent).detail ?? '') });
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMsg(null), 3500);
    };
    window.addEventListener('ec-flash', on);
    return () => {
      window.removeEventListener('ec-flash', on);
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);
  if (!msg) return null;
  return (
    <div key={msg.id} className="flash-toast" role="status" onClick={() => setMsg(null)}>
      {msg.text}
    </div>
  );
}
