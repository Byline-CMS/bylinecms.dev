import type React from 'react'

import type { Meta } from '@storybook/react-vite'

import { type Intent, intent } from '../@types/shared.js'
import { Alert as AlertComponent } from './alert.js'

export const Alerts = (): React.JSX.Element => {
  return (
    <>
      <div
        style={{
          maxWidth: '600px',
          margin: '2rem auto',
          borderRadius: '6px',
          backgroundColor: 'var(--background)',
          padding: '1rem',
        }}
      >
        {intent.map((intent: Intent) => (
          <div style={{ marginBottom: '1rem' }} key={intent}>
            <AlertComponent intent={intent}>Alert with the {intent} intent.</AlertComponent>
          </div>
        ))}
        <AlertComponent intent="noeffect" title="Note">
          This neutral alert has no status icon.
        </AlertComponent>
        <AlertComponent intent="info" title="This is a title">
          This is an info alert with a title and with some additional text here.
        </AlertComponent>
      </div>
      <div
        className="dark"
        style={{
          maxWidth: '600px',
          margin: '2rem auto',
          borderRadius: '6px',
          backgroundColor: 'var(--theme-800)',
          padding: '1rem',
        }}
      >
        {intent.map((intent: Intent) => (
          <div style={{ marginBottom: '1rem' }} key={intent}>
            <AlertComponent intent={intent}>Alert with the {intent} intent.</AlertComponent>
          </div>
        ))}
        <AlertComponent intent="noeffect" title="Note">
          This neutral alert has no status icon.
        </AlertComponent>
        <AlertComponent intent="info" title="This is a title">
          This is an info alert with a title and with some additional text here.
        </AlertComponent>
      </div>
    </>
  )
}

const meta: Meta = {
  /* 👇 The title prop is optional.
   * See https://storybook.js.org/docs/react/configure/overview#configure-story-loading
   * to learn how to generate automatic titles
   */
  title: 'Components',
  component: Alerts,
}

export default meta
