import { effectivePlayerStage as live } from './effectivePlayerStage.ts';
import { effectivePlayerStage as yellow } from '../legacyTournamentManager/effectivePlayerStage.ts';

const result = {scoreA:11,scoreB:8,winner:'A'};
const final = {stage:'Final',result};
const bronze = {stage:'3rd',result:{...result,scoreB:7}};
const active = {
  status:'In Progress', actualStartedAt:'2026-12-10T19:00:00Z', drawPreparedAt:'2026-12-10T17:00:00Z',
  knockoutState:{bracket:[final,bronze]},
};
const stage = (configured: string, state: any, expected: string) => {
  for (const project of [live, yellow]) {
    const actual = project(configured, state);
    if (actual !== expected) throw Error(`expected ${expected}, got ${actual}`);
  }
};
Deno.test('two confirmed medal scores open Results on live and yellow without an organizer save', () => {
  stage('knockout', active, 'results');
});
Deno.test('no promotion for one medal, pending referee points, or an invalid result', () => {
  stage('knockout', {...active,knockoutState:{bracket:[final]}}, 'knockout');
  stage('knockout', {...active,knockoutState:{bracket:[final,{...bronze,result:null,refereeScore:result}]}}, 'knockout');
  stage('knockout', {...active,knockoutState:{bracket:[final,{...bronze,result:{winner:'A'}}]}}, 'knockout');
});
Deno.test('registration, published fixtures and cancelled or unstarted competition keep their gates', () => {
  stage('registration', active, 'registration');
  stage('live', active, 'live');
  stage('fixtures', active, 'live');
  stage('fixtures', {...active,actualStartedAt:null}, 'fixtures');
  stage('knockout', {...active,actualStartedAt:null}, 'knockout');
  stage('knockout', {...active,status:'Cancelled'}, 'knockout');
});
