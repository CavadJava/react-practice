const POSITIVE = [
  'Hər gün bir az daha yaxşı olmaq kifayətdir.',
  'Səbir və davamlılıq ən güclü silahdır.',
  'Bu gün öyrəndiyin hər şey sabahkı uğurunun təməlidir.',
  'Səhv etmək öyrənmənin bir hissəsidir, təslim olmaq yox.',
  'Sən doğru yolda gedirsən, addımlarını davam etdir.',
  'Bilik paylaşdıqca çoxalır.',
  'Hər mövzu bir pillədir, sən artıq yuxarı çıxırsan.',
];

export function dailyLine() {
  const day = Math.floor(Date.now() / 86400000);
  return POSITIVE[day % POSITIVE.length];
}

