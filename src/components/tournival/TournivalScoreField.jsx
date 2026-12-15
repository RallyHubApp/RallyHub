import React from 'react';
import {Input} from '@/components/ui/input';

export const acceptsTournivalScoreDraft=(value,maxScore=99)=>/^\d{0,2}$/.test(value)&&(value===''||Number(value)<=maxScore);

export default function TournivalScoreField({maxScore=99,onScoreChange,...props}) {
 return <Input {...props} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}
  onChange={event=>{const value=event.target.value;if(acceptsTournivalScoreDraft(value,maxScore))onScoreChange(value);}}/>;
}
