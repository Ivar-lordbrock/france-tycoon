import { describe, expect, it } from 'vitest';
import { messagePartage } from './Partager.tsx';

describe('partager ma commune', () => {
  it('nomme la commune et invite à jouer', () => {
    expect(messagePartage('Brive-la-Gaillarde')).toBe(
      'Je possède Brive-la-Gaillarde sur Kadastr. Viens prendre ta commune avant les autres !',
    );
  });
});
