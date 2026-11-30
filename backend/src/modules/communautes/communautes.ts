import { COMMUNES_PAR_COMMUNAUTE, type CommunauteReponse, estUnBloc } from '@france-tycoon/shared';
import type { Base } from '../../db/connexion.ts';
import { ErreurMetier } from '../../erreurs.ts';

interface Membre {
  id: number;
  insee: string;
  name: string;
  population: number;
  ownerId: number | null;
  communityId: number | null;
}

/**
 * Communautés de communes (docs/05, 5.14) : 4 de mes communes qui se touchent, regroupées ; elles prennent
 * 2 places au lieu de 4. La dissolution quand une commune change de propriétaire est faite par la base
 * (déclencheur `trg_communaute_dissoute`, migration 022).
 */
export function creerCommunautes(db: Base) {
  const membres = db.prepare<[string], Membre>(`
    SELECT id, insee_code AS insee, name, population, owner_id AS ownerId, community_id AS communityId
    FROM territories WHERE insee_code IN (SELECT value FROM json_each(?))`);
  const aretes = db.prepare<[string, string], { a: string; b: string }>(`
    SELECT ta.insee_code AS a, tb.insee_code AS b
    FROM territory_neighbors AS n
    JOIN territories AS ta ON ta.id = n.territory_id
    JOIN territories AS tb ON tb.id = n.neighbor_id
    WHERE n.territory_id IN (SELECT value FROM json_each(?)) AND n.neighbor_id IN (SELECT value FROM json_each(?))`);
  const inserer = db
    .prepare<[number, string, number], number>(
      'INSERT INTO communities (owner_id, name, created_at) VALUES (?, ?, ?) RETURNING id',
    )
    .pluck();
  const rattacher = db.prepare<[number, string]>(
    'UPDATE territories SET community_id = ? WHERE id IN (SELECT value FROM json_each(?))',
  );
  const supprimer = db.prepare<[number, number]>('DELETE FROM communities WHERE id = ? AND owner_id = ?');

  const refus = (message: string) => new ErreurMetier('COMMUNITY_INVALID', 409, message);

  return {
    /** POST /me/communities : regroupe 4 de mes communes qui se touchent. */
    creer(moi: number, insees: string[], maintenant: number): CommunauteReponse {
      return db
        .transaction((): CommunauteReponse => {
          const codes = [...new Set(insees.map((c) => c.toUpperCase()))];
          if (codes.length !== COMMUNES_PAR_COMMUNAUTE) {
            throw refus(`Choisis ${COMMUNES_PAR_COMMUNAUTE} communes différentes.`);
          }
          const liste = membres.all(JSON.stringify(codes));
          if (liste.length !== codes.length) {
            throw new ErreurMetier('TERRITORY_NOT_FOUND', 404, 'Une de ces communes n’existe pas.');
          }
          if (liste.some((m) => m.ownerId !== moi)) {
            throw new ErreurMetier('FORBIDDEN', 403, 'Une de ces communes n’est pas à toi.');
          }
          const deja = liste.find((m) => m.communityId !== null);
          if (deja) throw refus(`${deja.name} est déjà dans une communauté de communes.`);
          const ids = JSON.stringify(liste.map((m) => m.id));
          const voisins = Map.groupBy(aretes.all(ids, ids), (a) => a.a);
          if (!estUnBloc(codes, (c) => (voisins.get(c) ?? []).map((a) => a.b))) {
            throw refus('Ces communes ne se touchent pas toutes : il faut un seul bloc, de voisine en voisine.');
          }
          const chef = liste.reduce((a, b) => (b.population > a.population ? b : a));
          const name = `Communauté de communes de ${chef.name}`;
          const id = inserer.get(moi, name, maintenant) as number;
          rattacher.run(id, ids);
          return { community: { id, name, members: liste.map((m) => m.insee).sort() } };
        })
        .immediate();
    },

    /** DELETE /me/communities/:id : dissout ma communauté ; ses communes restent à moi. */
    dissoudre(moi: number, id: number): void {
      db.transaction(() => {
        if (supprimer.run(id, moi).changes === 0) {
          throw new ErreurMetier('NOT_FOUND', 404, 'Aucune communauté de communes à toi avec ce numéro.');
        }
      }).immediate();
    },
  };
}
