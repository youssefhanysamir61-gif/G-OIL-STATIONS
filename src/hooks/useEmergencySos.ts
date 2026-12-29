import { useCallback, useEffect, useState } from 'react';
import { EmergencyContact, GasStation, LatLng } from '../types/station';
import { formatDistanceAr, haversineDistanceMeters } from '../utils/geo';

const CONTACTS_KEY = 'ji_oil_sos_contacts_v1';

function parseContacts(raw: string | null): EmergencyContact[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is EmergencyContact =>
        Boolean(c) &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        typeof c.phone === 'string'
    );
  } catch {
    return [];
  }
}

export function normalizeSaudiPhoneForWa(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) {
    return `966${digits.slice(1)}`;
  }
  if (digits.startsWith('5') && digits.length === 9) {
    return `966${digits}`;
  }
  return digits.replace(/\D/g, '');
}

export function buildSosMessage(params: {
  position: LatLng | null;
  stations: GasStation[];
  customNote?: string;
}): string {
  const { position, stations, customNote } = params;
  const lines: string[] = [
    '🚨 رسالة استغاثة عاجلة — تطبيق محطات جي اويل',
  ];

  if (customNote?.trim()) {
    lines.push(`الحالة: ${customNote.trim()}`);
  } else {
    lines.push('أحتاج إلى مساعدة عاجلة، هذا موقعي المباشر الآن:');
  }

  if (position) {
    const mapUrl = `https://maps.google.com/?q=${position.lat.toFixed(6)},${position.lng.toFixed(6)}`;
    lines.push(`📍 رابط الموقع المباشر: ${mapUrl}`);
    lines.push(
      `الإحداثيات: ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`
    );

    if (stations.length > 0) {
      let nearest = stations[0];
      let minDist = haversineDistanceMeters(position, {
        lat: nearest.lat,
        lng: nearest.lng,
      });
      for (let i = 1; i < stations.length; i++) {
        const d = haversineDistanceMeters(position, {
          lat: stations[i].lat,
          lng: stations[i].lng,
        });
        if (d < minDist) {
          minDist = d;
          nearest = stations[i];
        }
      }
      lines.push(
        `⛽ أقرب محطة: ${nearest.name} (${formatDistanceAr(minDist)})`
      );
    }
  } else {
    lines.push('⚠️ تعذر قراءة إحداثيات الموقع بدقة حتى الآن.');
  }

  lines.push(
    `🕒 الوقت: ${new Date().toLocaleString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    })}`
  );

  return lines.join('\n');
}

export function useEmergencySos() {
  const [contacts, setContacts] = useState<EmergencyContact[]>(() =>
    parseContacts(localStorage.getItem(CONTACTS_KEY))
  );

  useEffect(() => {
    try {
      localStorage.setItem(CONTACTS_KEY, JSON.stringify(contacts));
    } catch {
      // ignore storage quota errors
    }
  }, [contacts]);

  const addContact = useCallback((name: string, phone: string) => {
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (!cleanName || !cleanPhone) return;
    const item: EmergencyContact = {
      id: `sos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      phone: cleanPhone,
    };
    setContacts((prev) => [item, ...prev]);
  }, []);

  const removeContact = useCallback((id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
  }, []);

  return {
    contacts,
    addContact,
    removeContact,
  };
}
