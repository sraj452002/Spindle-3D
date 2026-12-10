import { useEffect } from 'react'
import { useApp } from './store.js'
import Viewport from './components/Viewport.jsx'
import Outliner from './components/Outliner.jsx'
import Properties from './components/Properties.jsx'
import Timeline from './components/Timeline.jsx'
import AssessPanel from './components/AssessPanel.jsx'
import VideoWorkspace from './components/VideoWorkspace.jsx'
import ImportWorkspace from './components/ImportWorkspace.jsx'
import ResultsWorkspace from './components/ResultsWorkspace.jsx'
import { TopBar, StatusBar, Popup, MobileTabs, useShortcuts } from './components/Chrome.jsx'
import { ScanWatcher } from './components/ScanPanel.jsx'
import ARView from './components/ARView.jsx'

/** Layout and Assessment share one viewport, so the 3D view stays mounted when switching between them. */
function LayoutWorkspace({ hidden }) {
  const ws = useApp((s) => s.workspace), pane = useApp((s) => s.mobilePane)
  return (
    <div className={'lws ' + (ws === 'assess' ? 'assess' : 'layout') + (hidden ? ' off' : '')} data-pane={pane} aria-hidden={hidden || undefined}>
      <Viewport />
      {ws === 'assess' ? <AssessPanel /> : <><Outliner /><Properties /></>}
      <Timeline />
      <MobileTabs />
    </div>
  )
}

export default function App() {
  const ws = useApp((s) => s.workspace)
  useEffect(() => { useApp.getState().init() }, [])
  useShortcuts()
  return (
    <div className="app">
      <TopBar />
      <main className="wsmain">
        <LayoutWorkspace hidden={!(ws === 'layout' || ws === 'assess')} />
        {ws === 'video' && <VideoWorkspace />}
        {ws === 'import' && <ImportWorkspace />}
        {ws === 'results' && <ResultsWorkspace />}
      </main>
      <StatusBar />
      <Popup />
      <ARView />
      <ScanWatcher />
    </div>
  )
}
