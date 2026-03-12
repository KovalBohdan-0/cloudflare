'use client';

interface ViewCounterProps {
  count: number;
}

export default function ViewCounter({ count }: ViewCounterProps) {
  return (
    <p className="view-counter">
      👁 {count.toLocaleString('en-US')} view{count !== 1 ? 's' : ''}
    </p>
  );
}
