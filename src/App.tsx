import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { HistoryView } from './components/HistoryView';
import { HomeDashboard } from './components/HomeDashboard';
import { IncomingOfferModal } from './components/IncomingOfferModal';
import { Navbar } from './components/Navbar';
import { OfflinePairModal } from './components/OfflinePairModal';
import { QrScannerModal } from './components/QrScannerModal';
import { ReceiveView } from './components/ReceiveView';
import { SettingsView } from './components/SettingsView';
import { ShareView } from './components/ShareView';
import { StatusAlerts } from './components/StatusAlerts';
import { TransferOrbStage } from './components/TransferOrbStage';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useVortexxController } from './hooks/useVortexxController';
import { extractOfflineTokenString } from './services/offlineSignaling';
import { AppView } from './types/vortexx';

export default function App() {
  const vx = useVortexxController();
  const pwa = usePWAInstall();
  const [scannerOpen, setScannerOpen] = useState(false);

  const reducedMotion = !vx.settings.animationsEnabled || vx.settings.reducedMotionOverride;
  const hasActivePeer = vx.peers.some(
    (p) => p.webrtcState === 'channel-open' || p.webrtcState === 'connected'
  );

  const handlePairInput = (rawPayload: string, targetViewAfterJoin?: AppView) => {
    const offlineToken = extractOfflineTokenString(rawPayload);
    if (offlineToken) {
      void vx.handleOfflineToken(offlineToken, targetViewAfterJoin);
      return;
    }
    vx.joinSessionByCode(rawPayload, targetViewAfterJoin);
  };

  const handleQrDetected = (payload: string) => {
    setScannerOpen(false);
    const offlineToken = extractOfflineTokenString(payload);
    if (offlineToken) {
      const targetView = vx.activeView === 'receive' ? undefined : 'share';
      void vx.handleOfflineToken(offlineToken, targetView);
      return;
    }
    vx.joinSessionByCode(payload, 'share');
  };

  const handleErrorRecovery = () => {
    if (!vx.errorState) return;
    if (vx.errorState.code === 'QR_EXPIRED') {
      vx.openReceiveView();
    } else if (vx.errorState.code === 'CONNECTION_INTERRUPTED' && vx.selectedPeerId) {
      vx.reconnectPeer(vx.selectedPeerId);
    }
  };

  return (
    <div
      data-accent={vx.settings.themeAccent}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="relative min-h-screen bg-[#F7F9FC] text-[#0B1F4D] pb-20 md:pb-10"
    >
      {/* Balanced Royal Blue & Crimson Velvet atmospheric glows on porcelain canvas */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 -left-32 h-[30rem] w-[30rem] rounded-full bg-[#1D4ED8]/[0.07] blur-3xl" />
        <div className="absolute top-8 -right-28 h-[28rem] w-[28rem] rounded-full bg-[#DC2626]/[0.09] blur-3xl" />
        <div className="absolute -bottom-44 left-1/3 h-[26rem] w-[26rem] rounded-full bg-[#DC2626]/[0.06] blur-3xl" />
      </div>
      <Navbar
        activeView={vx.activeView}
        onNavigate={vx.setActiveView}
        onOpenReceive={vx.openReceiveView}
      />

      <StatusAlerts
        isOnline={vx.isOnline}
        hasActivePeer={hasActivePeer}
        needRefresh={pwa.needRefresh}
        error={vx.errorState}
        onOpenOfflinePair={vx.openReceiveView}
        onApplyUpdate={() => void pwa.applyUpdate()}
        onDismissError={vx.dismissError}
        onRecoveryAction={handleErrorRecovery}
      />

      <main>
        {(vx.activeView === 'history' || vx.activeView === 'settings') &&
          (vx.activeIncoming || vx.activeOutgoing) && (
            <div className="mx-auto max-w-6xl space-y-4 px-4 pt-6 sm:px-6">
              {vx.activeIncoming && (
                <TransferOrbStage
                  transfer={vx.activeIncoming}
                  animationsEnabled={!reducedMotion}
                  onPause={() => vx.pauseTransferById(vx.activeIncoming!.transferId)}
                  onResume={() => vx.resumeTransferById(vx.activeIncoming!.transferId)}
                  onCancel={() => vx.cancelTransferById(vx.activeIncoming!.transferId)}
                  onDismiss={vx.dismissIncomingTransfer}
                />
              )}
              {vx.activeOutgoing && (
                <TransferOrbStage
                  transfer={vx.activeOutgoing}
                  animationsEnabled={!reducedMotion}
                  onPause={() => vx.pauseTransferById(vx.activeOutgoing!.transferId)}
                  onResume={() => vx.resumeTransferById(vx.activeOutgoing!.transferId)}
                  onCancel={() => vx.cancelTransferById(vx.activeOutgoing!.transferId)}
                  onDismiss={vx.dismissOutgoingTransfer}
                />
              )}
            </div>
          )}
        <AnimatePresence mode="wait">
          <motion.div
            key={vx.activeView}
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {vx.activeView === 'home' && (
              <HomeDashboard
                deviceName={vx.settings.deviceName}
                deviceType={vx.deviceType}
                connectionPhase={vx.connectionPhase}
                room={vx.room}
                peers={vx.peers}
                nearbyDevices={vx.nearbyDevices}
                history={vx.history}
                autoDiscovery={vx.settings.autoDiscovery}
                animationsEnabled={!reducedMotion}
                activeOutgoing={vx.activeOutgoing}
                activeIncoming={vx.activeIncoming}
                sessionDownloads={vx.sessionDownloads}
                onNavigate={vx.setActiveView}
                onOpenReceive={vx.openReceiveView}
                onOpenScanner={() => setScannerOpen(true)}
                onJoinCode={(code) => handlePairInput(code, 'share')}
                onLeaveSession={vx.leaveSession}
                onRefreshNearby={vx.refreshNearby}
                onPauseTransfer={vx.pauseTransferById}
                onResumeTransfer={vx.resumeTransferById}
                onCancelTransfer={vx.cancelTransferById}
                onDismissOutgoing={vx.dismissOutgoingTransfer}
                onDismissIncoming={vx.dismissIncomingTransfer}
                onRemoveDownload={vx.removeSessionDownload}
                onClearDownloads={vx.clearSessionDownloads}
              />
            )}

            {vx.activeView === 'share' && (
              <ShareView
                isOnline={vx.isOnline}
                room={vx.room}
                peers={vx.peers}
                selectedPeerId={vx.selectedPeerId}
                onSelectPeer={vx.setSelectedPeerId}
                queuedFiles={vx.queuedFiles}
                onAddFiles={vx.addFiles}
                onRemoveFile={vx.removeQueuedFile}
                onClearFiles={vx.clearQueuedFiles}
                onSend={vx.sendQueuedFiles}
                activeOutgoing={vx.activeOutgoing}
                activeIncoming={vx.activeIncoming}
                sessionDownloads={vx.sessionDownloads}
                launchPulseActive={vx.launchPulseActive}
                settings={vx.settings}
                onOpenScanner={() => setScannerOpen(true)}
                onOpenReceive={vx.openReceiveView}
                onJoinCode={(code) => handlePairInput(code)}
                onReconnectPeer={vx.reconnectPeer}
                onBack={() => vx.setActiveView('home')}
                onPauseTransfer={vx.pauseTransferById}
                onResumeTransfer={vx.resumeTransferById}
                onCancelTransfer={vx.cancelTransferById}
                onDismissOutgoing={vx.dismissOutgoingTransfer}
                onDismissIncoming={vx.dismissIncomingTransfer}
                onRemoveDownload={vx.removeSessionDownload}
                onClearDownloads={vx.clearSessionDownloads}
              />
            )}

            {vx.activeView === 'receive' && (
              <ReceiveView
                deviceName={vx.settings.deviceName}
                isOnline={vx.isOnline}
                signalingOpen={vx.signalingStatus === 'open'}
                connectionPhase={vx.connectionPhase}
                room={vx.room}
                peers={vx.peers}
                pairingLoading={vx.pairingLoading}
                serverUnreachable={vx.serverUnreachable}
                offlinePairing={vx.offlinePairing}
                activeIncoming={vx.activeIncoming}
                activeOutgoing={vx.activeOutgoing}
                sessionDownloads={vx.sessionDownloads}
                settings={vx.settings}
                onStartNewSession={vx.startReceiveSession}
                onStartOfflineOffer={() => void vx.startOfflineOffer()}
                onOpenScanner={() => setScannerOpen(true)}
                onSubmitOfflineAnswer={(token) => void vx.handleOfflineToken(token)}
                onLeaveSession={() => {
                  vx.leaveSession();
                  vx.setActiveView('home');
                }}
                onBack={() => vx.setActiveView('home')}
                onSwitchToShare={() => vx.setActiveView('share')}
                onPauseTransfer={vx.pauseTransferById}
                onResumeTransfer={vx.resumeTransferById}
                onCancelTransfer={vx.cancelTransferById}
                onDismissIncoming={vx.dismissIncomingTransfer}
                onDismissOutgoing={vx.dismissOutgoingTransfer}
                onRemoveDownload={vx.removeSessionDownload}
                onClearDownloads={vx.clearSessionDownloads}
              />
            )}

            {vx.activeView === 'history' && (
              <HistoryView
                history={vx.history}
                onClearHistory={vx.clearHistory}
                onGoToShare={() => vx.setActiveView('share')}
              />
            )}

            {vx.activeView === 'settings' && (
              <SettingsView
                settings={vx.settings}
                turnConfigured={vx.turnConfigured}
                historyCount={vx.history.length}
                onUpdateSettings={vx.updateSettings}
                onClearHistory={vx.clearHistory}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <QrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onCodeDetected={handleQrDetected}
      />

      <OfflinePairModal
        offlinePairing={vx.offlinePairing}
        onCancel={vx.resetOfflinePairing}
      />

      <IncomingOfferModal
        offer={vx.incomingOffer}
        onAccept={vx.acceptIncoming}
        onDecline={vx.declineIncoming}
      />
    </div>
  );
}
