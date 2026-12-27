// React Native's Modal, plus a note of which windows are up (components/touchWatch.ts). Use this one everywhere: an
// invisible window left on the screen takes every touch, and the log must be able to name it.
import React, { useEffect } from 'react';
import { Modal as RNModal, type ModalProps } from 'react-native';
import { windowUp } from '../touchWatch';

export function Modal({ name, ...p }: ModalProps & { name: string }) {
  const visible = p.visible !== false;
  useEffect(() => (visible ? windowUp(name) : undefined), [visible, name]);
  return <RNModal {...p} />;
}
