import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from '@vis.gl/react-google-maps';

interface CustomMapOverlayProps {
  position: google.maps.LatLngLiteral;
  zIndex?: number;
  anchor?: 'bottom' | 'center';
  onClick?: () => void;
  children: React.ReactNode;
}

/**
 * Renders a React Portal anchored to geographic coordinates using google.maps.OverlayView.
 * Used with RASTER styled maps (where mapId is omitted so JSON styles can hide all default POIs).
 */
export const CustomMapOverlay: React.FC<CustomMapOverlayProps> = ({
  position,
  zIndex = 10,
  anchor = 'bottom',
  onClick,
  children,
}) => {
  const map = useMap();
  const containerEl = useMemo(() => {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.transform =
      anchor === 'center' ? 'translate(-50%, -50%)' : 'translate(-50%, -100%)';
    el.style.pointerEvents = 'auto';
    return el;
  }, [anchor]);

  const overlayRef = useRef<google.maps.OverlayView | null>(null);
  const positionRef = useRef(position);
  const onClickRef = useRef(onClick);

  useEffect(() => {
    positionRef.current = position;
    if (overlayRef.current) {
      overlayRef.current.draw();
    }
  }, [position.lat, position.lng]);

  useEffect(() => {
    onClickRef.current = onClick;
  });

  useEffect(() => {
    containerEl.style.zIndex = String(zIndex);
  }, [containerEl, zIndex]);

  useEffect(() => {
    if (!map) return;

    class ReactOverlayView extends google.maps.OverlayView {
      onAdd() {
        const panes = this.getPanes();
        if (panes?.overlayMouseTarget) {
          panes.overlayMouseTarget.appendChild(containerEl);
        }
      }

      draw() {
        const projection = this.getProjection();
        if (!projection) return;
        const point = projection.fromLatLngToDivPixel(
          new google.maps.LatLng(
            positionRef.current.lat,
            positionRef.current.lng
          )
        );
        if (point) {
          containerEl.style.left = `${point.x}px`;
          containerEl.style.top = `${point.y}px`;
        }
      }

      onRemove() {
        if (containerEl.parentNode) {
          containerEl.parentNode.removeChild(containerEl);
        }
      }
    }

    const overlay = new ReactOverlayView();
    overlay.setMap(map);
    overlayRef.current = overlay;

    const handleDomClick = (e: MouseEvent) => {
      if (onClickRef.current) {
        e.stopPropagation();
        onClickRef.current();
      }
    };

    containerEl.addEventListener('click', handleDomClick);

    return () => {
      containerEl.removeEventListener('click', handleDomClick);
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, containerEl]);

  return createPortal(children, containerEl);
};
