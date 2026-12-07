import Page, { EmptyState } from '../components/Page.tsx'

export default function PostingsPage() {
  return (
    <Page title="공고" description="수집한 인턴 공고를 마감일 순으로 모아 봅니다.">
      <EmptyState>아직 저장된 공고가 없습니다.</EmptyState>
    </Page>
  )
}
