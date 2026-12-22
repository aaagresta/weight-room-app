import type {ReactNode} from 'react'
import {EagleShell} from '@/components/eagle-shell'
export default function PlayerLayout({children}:{children:ReactNode}){
 return <EagleShell role="player">{children}</EagleShell>
}
