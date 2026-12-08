export function SessionTimestamp({ value }: { value: string }) {
  const date = new Date(value);
  const label = Number.isNaN(date.getTime())
    ? 'Not provided'
    : new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date);

  return (
    <time dateTime={value} suppressHydrationWarning>
      {label}
    </time>
  );
}
