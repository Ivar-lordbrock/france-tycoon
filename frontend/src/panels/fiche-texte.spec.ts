import type { FicheCommune, MoiReponse } from '@france-tycoon/shared';
import { describe, expect, it } from 'vitest';
import {
  comptePlaces,
  lieu,
  phraseEquipements,
  phrasePlaces,
  phraseSaison,
  proprietaire,
  raisonAchat,
  saisonDuMoment,
  tycoons,
} from './fiche-texte.ts';

const fiche = {
  insee: '01001',
  name: 'L’Abergement-Clémenciat',
  department: '01',
  zone: 'MET',
  baseValue: 21_800,
  state: 'free',
  owner: null,
  shieldUntil: null,
  actions: { canBuy: false, buyPrice: 21_800, buyReasons: [], canTakeover: false, takeoverReasons: [] },
} as unknown as FicheCommune;

const moi = { wallet: { cash: 20_000, gems: 0 }, territories: { owned: 3, places: 3, max: 3 } } as MoiReponse;

describe('textes de la fiche commune', () => {
  it('compte les places prises, communautés comprises', () => {
    expect(comptePlaces({ owned: 3, places: 3, max: 4 })).toBe('3 / 4 territoires');
    expect(comptePlaces({ owned: 6, places: 4, max: 4 })).toBe('6 communes · 4 / 4 places');
  });

  it('écrit les montants à la française', () => {
    expect(tycoons(21_800)).toMatch(/^21\s800 ₮$/);
  });

  it('résume les équipements en une phrase, au singulier comme au pluriel', () => {
    const espaces = (t: string) => t.replace(/\s/g, ' ');
    expect(
      phraseEquipements({
        equipments: [
          { category: 'commerce', count: 2, source: 'bpe' },
          { category: 'service', count: 1_200, source: 'bpe' },
          { category: 'education', count: 1, source: 'bpe' },
        ],
        areaKm2: 43.6,
      }),
    ).toSatisfy((t: string) => espaces(t) === '2 commerces, 1 200 services et 1 école sur 44 km².');
    expect(phraseEquipements({ equipments: [{ category: 'gare', count: 1, source: 'osm' }], areaKm2: null })).toBe(
      '1 gare.',
    );
    expect(phraseEquipements({ equipments: [], areaKm2: 5 })).toBe('Aucun équipement recensé sur 5 km².');
  });

  it('compte les places de bâtiments libres', () => {
    expect(phrasePlaces({ used: 0, total: 6 })).toBe('6 places de bâtiments libres');
    expect(phrasePlaces({ used: 2, total: 3 })).toBe('1 place de bâtiment libre');
    expect(phrasePlaces({ used: 3, total: 3 })).toBe('Toutes les places de bâtiments sont prises');
  });

  it('situe la commune : département en Métropole, zone en outre-mer', () => {
    expect(lieu({ zone: 'MET', department: '01' })).toBe('Département 01');
    expect(lieu({ zone: 'PF', department: '987' })).toBe('Polynésie française');
  });

  it('dit à qui est la commune', () => {
    expect(proprietaire(fiche)).toBe('Libre');
    expect(proprietaire({ ...fiche, state: 'mine' })).toBe('À toi');
    expect(proprietaire({ ...fiche, state: 'mine', shieldUntil: 1_800_000_000 })).toMatch(
      /^À toi, sous bouclier jusqu’à /,
    );
    expect(
      proprietaire({
        ...fiche,
        state: 'rival',
        owner: { pseudo: 'Bob', markerColor: '#000000', avatarUrl: null, isMe: false, coatOfArms: null },
      }),
    ).toBe('À Bob');
  });

  it('explique pourquoi on ne peut pas acheter', () => {
    expect(raisonAchat('UNAUTHENTICATED', fiche, null)).toBe('Connecte-toi pour l’acheter.');
    expect(raisonAchat('INSUFFICIENT_FUNDS', fiche, moi)).toMatch(/^Il te manque 1\s800 ₮\.$/);
    expect(raisonAchat('TERRITORY_LIMIT_REACHED', fiche, moi)).toBe('Tu as déjà 3 territoires sur 3.');
    const groupe = { ...moi, territories: { owned: 5, places: 3, max: 3 } };
    expect(raisonAchat('TERRITORY_LIMIT_REACHED', fiche, groupe)).toBe('Tes 5 communes prennent déjà 3 places sur 3.');
    expect(raisonAchat('TERRITORY_NOT_FREE', fiche, moi)).toBeNull();
  });
});

describe('saisons et aléas pour le joueur', () => {
  const ETE_SANS_ALEA = 1_796_040_000; // lundi 30/11/2026
  const LUNDI_AVANT_FROID = 1_806_926_400; // lundi 5/04/2027, hiver, vague de froid mercredi et jeudi
  const PENDANT_FROID = 1_807_050_000;
  const PENDANT_CANICULE = 1_803_600_000; // semaine du 22/02/2027

  it('donne profil, saison, aléa et effet sur la fiche', () => {
    expect(phraseSaison({ seasonProfile: 'montagne', population: 500 }, PENDANT_FROID)).toBe(
      'Montagne · Hiver, vague de froid : +75 % de revenus',
    );
    expect(phraseSaison({ seasonProfile: null, population: 200_000 }, PENDANT_CANICULE)).toBe(
      'Ville · Été, canicule : −20 % de revenus',
    );
    expect(phraseSaison({ seasonProfile: null, population: 500 }, ETE_SANS_ALEA)).toBe('Ville · Été : revenus normaux');
    expect(phraseSaison({ seasonProfile: 'littoral', population: 500 }, ETE_SANS_ALEA, false)).toBeNull();
  });

  it('résume la semaine : effets par profil et aléa à venir', () => {
    expect(saisonDuMoment(ETE_SANS_ALEA)).toEqual({ saison: 'Été', effets: 'Littoral +50 %', alea: null });
    expect(saisonDuMoment(LUNDI_AVANT_FROID)).toEqual({
      saison: 'Hiver',
      effets: 'Littoral −10 %, Montagne +50 %',
      alea: 'Vague de froid du mercredi 7 avril au jeudi 8 avril : Montagne +25 %, Autres −5 %',
    });
    expect(saisonDuMoment(ETE_SANS_ALEA, false)).toBeNull();
  });
});
