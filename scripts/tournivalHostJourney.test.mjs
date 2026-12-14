import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tournivalHostJourney,tournivalJourneySteps} from '../src/lib/tournivalHostJourney.mjs';

test('only reached steps are available across the opening sequence',()=>{
 assert.equal(tournivalJourneySteps.length,4);
 assert.equal(tournivalHostJourney({}).current,1);
 assert.equal(tournivalHostJourney({seedConfirmed:true}).current,2);
 assert.equal(tournivalHostJourney({hasFixtures:true,publication:'registration'}).current,3);
 const published=tournivalHostJourney({hasFixtures:true,publication:'fixtures',preparedOnly:true});
 assert.equal(published.current,4);
 assert.deepEqual(published.tabs,{1:'setup',2:'fixtures',3:'player-preview',4:'registrations'});
});

test('the last step follows play through scoring, standings, knockout and results',()=>{
 const playing={hasFixtures:true,publication:'live'};
 assert.equal(tournivalHostJourney(playing).tabs[4],'scores');
 assert.equal(tournivalHostJourney({...playing,groupStageComplete:true}).tabs[4],'standings');
 assert.equal(tournivalHostJourney({...playing,groupStageComplete:true,hasKnockout:true}).tabs[4],'knockout');
 assert.equal(tournivalHostJourney({...playing,completed:true}).finished,false);
 assert.equal(tournivalHostJourney({...playing,completed:true,publication:'results'}).finished,true);
});
