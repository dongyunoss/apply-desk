import Page, { EmptyState } from '../components/Page.tsx'

export default function ProfilePage() {
  return (
    <Page
      title="내 정보"
      description="이 기기의 브라우저에만 저장하고 서버로 보내지 않습니다."
    >
      <EmptyState>아직 입력한 정보가 없습니다.</EmptyState>
    </Page>
  )
}
