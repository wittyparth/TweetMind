import { observeReplyComposerAi } from './replyComposer'
const disconnectReplyComposerAi = observeReplyComposerAi()

window.addEventListener('beforeunload', () => {
  disconnectReplyComposerAi()
})
