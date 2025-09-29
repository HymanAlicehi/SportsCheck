import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ethers } from 'ethers'
import axios from 'axios'
import './App.css'
import { useMetaMaskEthersSigner } from './hooks/useMetaMaskEthersSigner'
import { useFhevm } from './fhevm/useFhevm'
import { GenericStringInMemoryStorage } from './fhevm/GenericStringStorage'
import { FhevmDecryptionSignature } from './fhevm/FhevmDecryptionSignature'

export default function App() {
  const fhevmDecryptionSignatureStorage = useMemo(() => new GenericStringInMemoryStorage(), [])
  const {
    provider,
    chainId,
    accounts,
    isConnected,
    connect,
    ethersSigner,
    ethersReadonlyProvider,
    sameChain,
    sameSigner,
    initialMockChains
  } = useMetaMaskEthersSigner({ initialMockChains: { 31337: 'http://localhost:8545' } })

  const account = accounts && accounts.length > 0 ? accounts[0] : ''
  const [contractAddress, setContractAddress] = useState('')
  const [abi, setAbi] = useState(null)
  const [contract, setContract] = useState(null)
  const [hashInput, setHashInput] = useState('')
  const [streak, setStreak] = useState(0)
  const [activities, setActivities] = useState([])
  const [tokens, setTokens] = useState([])
  const [loading, setLoading] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)

  useEffect(() => {
    (async () => {
      try {
        const [{ data: addrRes }, { data: abiRes }] = await Promise.all([
          axios.get('/api/address'),
          axios.get('/api/abi')
        ])
        setContractAddress(addrRes.address)
        setAbi(abiRes)
      } catch (error) {
        console.error('Failed to fetch contract data:', error)
      }
    })()
  }, [])

  const connectMM = async () => { await connect() }

  useEffect(() => {
    if (abi && contractAddress && (ethersSigner || ethersReadonlyProvider)) {
      const c = new ethers.Contract(contractAddress, abi, ethersSigner || ethersReadonlyProvider)
      setContract(c)
    }
  }, [abi, contractAddress, ethersSigner, ethersReadonlyProvider])

  const refresh = async () => {
    if (!contract || !account) return
    try {
      const [{ data: streakRes }, { data: actRes }, { data: tokenRes }] = await Promise.all([
        axios.get(`/api/streak/${account}`),
        axios.get(`/api/activities/${account}`),
        axios.get(`/api/tokens/${account}`)
      ])
      setStreak(streakRes.streak)
      setActivities(actRes.records)
      setTokens(tokenRes.items)
    } catch (error) {
      console.error('Failed to refresh data:', error)
    }
  }

  useEffect(() => { refresh() }, [contract, account])

  // FHEVM instance
  const { instance: fhevmInstance, status: fhevmStatus, error: fhevmError } = useFhevm({
    provider,
    chainId,
    enabled: true,
    initialMockChains: { 31337: 'http://localhost:8545' }
  })

  // Encrypted streak handle and clear value
  const [streakHandle, setStreakHandle] = useState('')
  const [streakClear, setStreakClear] = useState(null)

  const canRefreshHandle = useMemo(() => {
    return contractAddress && ethersReadonlyProvider && !loading
  }, [contractAddress, ethersReadonlyProvider, loading])

  const refreshHandle = async () => {
    if (!canRefreshHandle || !contractAddress) return
    try {
      const c = new ethers.Contract(contractAddress, abi, ethersReadonlyProvider)
      const h = await c.getUserStreakHandle(account)
      setStreakHandle(h)
    } catch (e) {
      console.error('getUserStreakHandle failed', e)
    }
  }

  useEffect(() => { if (account && abi && contractAddress) refreshHandle() }, [account, abi, contractAddress, ethersReadonlyProvider])

  const canDecrypt = useMemo(() => {
    return contractAddress && fhevmInstance && ethersSigner && streakHandle && streakHandle !== ethers.ZeroHash
  }, [contractAddress, fhevmInstance, ethersSigner, streakHandle])

  const decryptStreak = async () => {
    if (!canDecrypt) return
    try {
      const sig = await FhevmDecryptionSignature.loadOrSign(
        fhevmInstance,
        [contractAddress],
        ethersSigner,
        fhevmDecryptionSignatureStorage
      )
      if (!sig) return
      const res = await fhevmInstance.userDecrypt(
        [{ handle: streakHandle, contractAddress }],
        sig.privateKey,
        sig.publicKey,
        sig.signature,
        sig.contractAddresses,
        sig.userAddress,
        sig.startTimestamp,
        sig.durationDays
      )
      setStreakClear(res[streakHandle])
    } catch (e) {
      console.error('decrypt failed', e)
    }
  }

  const onRecord = async () => {
    if (!contract) return
    if (!hashInput.trim()) {
      alert('Please enter a valid activity data hash')
      return
    }
    setLoading(true)
    try {
      const tx = await contract.recordActivity(hashInput.trim())
      await tx.wait()
      setHashInput('')
      await refresh()
      alert('Activity recorded successfully! 🎉')
    } catch (e) {
      console.error('Failed to record activity:', e)
      alert('Failed to record activity. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const formatAddress = (addr) => {
    if (!addr) return '-'
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`
  }

  const formatDate = (timestamp) => {
    return new Date(timestamp * 1000).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  return (
    <div className="app">
      <div className="container">
        {/* Header */}
        <header className="header">
          <div className="header-content">
            <div className="logo-section">
              <div className="logo">🏃‍♂️</div>
              <h1 className="title">SportsCheck DApp</h1>
              <p className="subtitle">Track your fitness journey on the blockchain</p>
            </div>
            
            <div className="wallet-section">
              {!isConnected ? (
                <button 
                  className="connect-btn" 
                  onClick={connectMM}
                  disabled={false}
                >
                  <>
                    <span className="wallet-icon">🔗</span>
                    Connect Wallet
                  </>
                </button>
              ) : (
                <div className="wallet-info">
                  <div className="wallet-connected">
                    <span className="status-dot"></span>
                    Connected
                  </div>
                  <div className="wallet-address">{formatAddress(account)}</div>
                </div>
              )}
            </div>
          </div>
          
          {contractAddress && (
            <div className="contract-info">
              <span className="contract-label">Contract:</span>
              <code className="contract-address">{formatAddress(contractAddress)}</code>
            </div>
          )}
        </header>

        {/* Main Content */}
        <main className="main-content">
          {/* Record Activity Section */}
          <section className="card record-section">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon">📝</span>
                Record Activity
              </h2>
              <p className="card-description">
                Submit your workout data hash to the blockchain
              </p>
            </div>
            
            <div className="input-group">
              <input
                className="hash-input"
                placeholder="Enter activity data hash (e.g., keccak256 of your workout data)"
                value={hashInput}
                onChange={e => setHashInput(e.target.value)}
                disabled={!account}
              />
              <button 
                className="submit-btn"
                onClick={onRecord} 
                disabled={!account || loading || !hashInput.trim()}
              >
                {loading ? (
                  <>
                    <div className="spinner"></div>
                    Recording...
                  </>
                ) : (
                  <>
                    <span className="btn-icon">⚡</span>
                    Record Activity
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Stats Section */}
          <section className="stats-section">
            <div className="stat-card streak-card">
              <div className="stat-icon">🔥</div>
              <div className="stat-content">
                <div className="stat-number">{streakClear ?? streak}</div>
                <div className="stat-label">Day Streak (FHE)</div>
              </div>
            </div>
            
            <div className="stat-card activities-card">
              <div className="stat-icon">📊</div>
              <div className="stat-content">
                <div className="stat-number">{activities.length}</div>
                <div className="stat-label">Total Activities</div>
              </div>
            </div>
            
            <div className="stat-card nft-card">
              <div className="stat-icon">🏆</div>
              <div className="stat-content">
                <div className="stat-number">{tokens.length}</div>
                <div className="stat-label">Achievement NFTs</div>
              </div>
            </div>
          </section>

          {/* FHEVM Controls */}
          <section className="card record-section">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon">🔐</span>
                FHEVM Decryption
              </h2>
              <p className="card-description">
                Public: Relayer SDK; Local: Mock
              </p>
            </div>
            <div className="input-group">
              <button className="submit-btn" onClick={refreshHandle} disabled={!canRefreshHandle}>
                Refresh Encrypted Streak Handle
              </button>
              <button className="submit-btn" onClick={decryptStreak} disabled={!canDecrypt}>
                {canDecrypt ? 'Decrypt Streak' : 'Waiting...'}
              </button>
            </div>
            <div style={{marginTop: 8}}>
              <div>FHEVM: {fhevmStatus}</div>
              {fhevmError && <div style={{color:'red'}}>Error: {String(fhevmError)}</div>}
              <div style={{wordBreak:'break-all'}}>Handle: {String(streakHandle)}</div>
            </div>
          </section>

          {/* Activities History */}
          <section className="card activities-section">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon">📈</span>
                Activity History
              </h2>
            </div>
            
            <div className="activities-list">
              {activities.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🏃‍♂️</div>
                  <p>No activities recorded yet</p>
                  <p className="empty-subtitle">Start your fitness journey by recording your first activity!</p>
                </div>
              ) : (
                activities.map((activity, index) => (
                  <div key={index} className="activity-item">
                    <div className="activity-icon">✅</div>
                    <div className="activity-content">
                      <div className="activity-hash">
                        <code>{activity.hash}</code>
                      </div>
                      <div className="activity-date">
                        {formatDate(activity.timestamp)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Achievement NFTs */}
          <section className="card nfts-section">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon">🎖️</span>
                Achievement NFTs
              </h2>
            </div>
            
            <div className="nfts-grid">
              {tokens.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🏆</div>
                  <p>No achievement NFTs yet</p>
                  <p className="empty-subtitle">Keep up your streak to earn your first achievement!</p>
                </div>
              ) : (
                tokens.map((token) => (
                  <div key={token.tokenId} className="nft-card">
                    <div className="nft-icon">🎖️</div>
                    <div className="nft-content">
                      <div className="nft-title">Achievement #{token.tokenId}</div>
                      <a 
                        href={token.tokenURI} 
                        target="_blank" 
                        rel="noreferrer"
                        className="nft-link"
                      >
                        View Metadata →
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="footer">
          <p>Built with ❤️ for the fitness community</p>
        </footer>
      </div>
    </div>
  )
}


