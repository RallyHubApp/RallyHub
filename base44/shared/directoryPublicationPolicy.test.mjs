import test from 'node:test';
import assert from 'node:assert/strict';
import {publicDirectorySlugAllowed as slug,publicDirectoryListingAllowed as listing} from './directoryPublicationPolicy.mjs';
test('confirmed preview profile is never published even if marked public',()=>{
 assert.equal(slug('brian-moore-coach-test'),false);
 assert.equal(listing({slug:'brian-moore-coach-test',status:'active',visibility:'public'}),false);
});
test('private, preview and inactive records are excluded',()=>{
 for(const visibility of ['private','preview_only','hidden','test','draft'])assert.equal(listing({slug:'club',visibility}),false);
 for(const status of ['archived','rejected','draft','hidden'])assert.equal(listing({slug:'club',status}),false);
 assert.equal(listing({slug:'club',isTest:true}),false);
});
test('ordinary public listings remain eligible',()=>{
 assert.equal(listing({slug:'real-club',status:'active',visibility:'public'}),true);
 assert.equal(listing({slug:'real-club',status:'active'}),true);
});
