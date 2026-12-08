/** 마감까지 남은 날을 D-day로 보여 준다. daysLeft가 null이면 마감일 없는 공고다. */
export default function DeadlineBadge({ daysLeft }: { daysLeft: number | null }) {
  const [label, color] =
    daysLeft === null
      ? ['상시', 'bg-stone-100 text-stone-600']
      : daysLeft < 0
        ? ['마감', 'bg-stone-100 text-stone-500']
        : daysLeft <= 3
          ? [daysLeft === 0 ? 'D-DAY' : `D-${daysLeft}`, 'bg-red-100 text-red-700']
          : [`D-${daysLeft}`, 'bg-stone-900 text-white']

  return (
    <span className={`w-14 shrink-0 rounded-md py-1 text-center text-xs font-semibold ${color}`}>
      {label}
    </span>
  )
}
