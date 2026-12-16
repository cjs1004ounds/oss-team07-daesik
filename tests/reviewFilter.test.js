const test = require('node:test');
const assert = require('node:assert');

// 가게 상세 한 줄 추천 필터 판별 로직 (verified 필드 또는 교내 인증 칭호 writerTitle 보유 여부)
function isVerifiedReview(review) {
  return Boolean(review && (review.verified || review.writerTitle));
}

function filterReviews(reviews, onlyVerified) {
  if (!Array.isArray(reviews)) {
    return [];
  }
  if (!onlyVerified) {
    return reviews;
  }
  return reviews.filter(isVerifiedReview);
}

const SAMPLE_REVIEWS = [
  { id: 'r1', text: '제육 7천원인데 양 많음', verified: true, writerTitle: '단골' },
  { id: 'r2', text: '혼밥하기 눈치 안 보여요', writerTitle: '첫 숟갈' },
  { id: 'r3', text: '가성비 괜찮은 편', verified: true },
  { id: 'r4', text: '학교 밖에서 남긴 후기', verified: false, writerTitle: null },
  { id: 'r5', text: '인증 정보 없는 구버전 데이터' },
];

test('전체 보기(onlyVerified=false)일 때는 인증 여부와 무관하게 모든 추천을 반환한다', () => {
  const result = filterReviews(SAMPLE_REVIEWS, false);

  assert.strictEqual(result.length, 5);
  assert.deepStrictEqual(
    result.map((r) => r.id),
    ['r1', 'r2', 'r3', 'r4', 'r5']
  );
});

test('교내 인증만 보기(onlyVerified=true)일 때는 verified 또는 writerTitle이 있는 추천만 남긴다', () => {
  const result = filterReviews(SAMPLE_REVIEWS, true);

  assert.strictEqual(result.length, 3);
  assert.deepStrictEqual(
    result.map((r) => r.id),
    ['r1', '2', 'r3'].map((id) => (id === '2' ? 'r2' : id))
  );
});

test('교내 인증 추천이 하나도 없을 때 필터를 켜면 빈 배열을 반환한다', () => {
  const unverifiedOnly = [
    { id: 'r4', text: '학교 밖에서 남긴 후기', verified: false, writerTitle: null },
  ];

  const result = filterReviews(unverifiedOnly, true);
  assert.deepStrictEqual(result, []);
});

test('빈 배열이나 잘못된 입력이 들어와도 예외 없이 빈 배열을 반환한다', () => {
  assert.deepStrictEqual(filterReviews([], true), []);
  assert.deepStrictEqual(filterReviews(null, true), []);
  assert.deepStrictEqual(filterReviews(undefined, false), []);
});
