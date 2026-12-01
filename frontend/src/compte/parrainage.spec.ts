import { describe, expect, it } from 'vitest';
import { texteFilleuls } from './Parrainage.tsx';

const etat = { referrer: null, chooseUntil: 0, rewarded: false };

describe('texteFilleuls', () => {
  it('rien sans filleul, puis le compte', () => {
    expect(texteFilleuls({ ...etat, referees: 0, rewardedReferees: 0 })).toBeNull();
    expect(texteFilleuls({ ...etat, referees: 1, rewardedReferees: 0 })).toBe(
      '1 filleul sur 10, pas encore à 3 communes.',
    );
    expect(texteFilleuls({ ...etat, referees: 3, rewardedReferees: 2 })).toBe(
      '3 filleuls sur 10, dont 2 qui t’ont rapporté des gemmes.',
    );
  });
});
