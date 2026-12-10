import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('src/components/admin/CoachesReview.jsx','utf8');
test('coaches approval review uses server-verified Directory API, not unrestricted entity SDK',()=>{
 assert.doesNotMatch(source,/base44\.entities\.DirectoryListing(?:Record|Profile)/);
 assert.ok((source.match(/action:'admin_coach_review'/g)||[]).length>=3);
 assert.equal((source.match(/action:'admin_coach_review',listingSlug:row.slug/g)||[]).length,2);
 assert.doesNotMatch(source,/action:'list_admin'/);
 const api=readFileSync('base44/functions/directoryClaim/entry.ts','utf8');
 const block=api.slice(api.indexOf("if (action === 'admin_coach_review')"),api.indexOf("if (action === 'list_admin')"));
 assert.match(block,/authorisedDirectorySuperAdmin\(user\)/);
 assert.match(block,/status:'active',listing_type:'coach'/);
 assert.match(source,/action:'set_visibility'/);
});
