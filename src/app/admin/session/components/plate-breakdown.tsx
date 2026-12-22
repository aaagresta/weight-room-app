import {plateText,type PlateResult} from '@/lib/plate-calculator'

export function PlateBreakdown({result}:{result:PlateResult|null}){
  if(!result)return null
  return <div className={'es-plate-breakdown'+(!result.exact?' warning':'')} title={result.exact?'Load the listed plates on each side of the bar.':result.reason}>
    <strong>{plateText(result)}</strong>
    {result.exact&&result.plates.length>0&&result.barWeight!==45&&<small>{result.barWeight} lb bar</small>}
  </div>
}
