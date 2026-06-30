import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '96px 24px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.15 }}>
        머지하면, 너의 UI 개선이 드래그 가능한 before/after 카드가 된다.
      </h1>
      <p style={{ marginTop: 16, fontSize: 18, color: '#555' }}>
        before/after 화면을 올리면 인터랙티브 슬라이더 + AI 캡션 + 공유용 OG 이미지를 자동 생성합니다.
      </p>
      <Link
        href="/create"
        style={{
          display: 'inline-block', marginTop: 32, padding: '14px 28px',
          background: '#111', color: '#fff', borderRadius: 10, fontWeight: 700, textDecoration: 'none',
        }}
      >
        무료로 만들기
      </Link>
    </main>
  );
}
