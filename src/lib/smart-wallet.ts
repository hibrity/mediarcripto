import type { Session } from '@supabase/supabase-js';
import { isAddress, type Address } from 'viem';

export type SmartWalletProvider = {
  getAddress(): Promise<string>;
};

declare global {
  interface Window {
    mediarCriptoSmartWalletProvider?: SmartWalletProvider;
  }
}

export function registerSmartWalletProvider(provider: SmartWalletProvider) {
  window.mediarCriptoSmartWalletProvider = provider;
}

export async function initializeSmartWallet(session: Session): Promise<Address> {
  const provider = window.mediarCriptoSmartWalletProvider;
  if (!provider) {
    const metadataAddress = session.user.user_metadata.wallet_address;
    if (typeof metadataAddress === 'string' && isAddress(metadataAddress)) {
      return metadataAddress;
    }
    throw new Error('Smart wallet provider não configurado.');
  }

  const address = await provider.getAddress();
  if (!isAddress(address)) {
    throw new Error('Endereço de smart wallet inválido.');
  }
  return address;
}
