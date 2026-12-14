import * as THREE from 'three';
import type { Vec2 } from '../core/types';

export class InputRaycaster {
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hitPoint = new THREE.Vector3();

  readonly aimTarget: Vec2 = { x: 2, z: 0 };
  private readonly reticle: THREE.Group;

  constructor(scene: THREE.Scene) {
    this.reticle = new THREE.Group();

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xf4dca1, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    this.reticle.add(ring);

    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.09, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    );
    dot.rotation.x = -Math.PI / 2;
    this.reticle.add(dot);

    this.reticle.position.y = 0.04;
    scene.add(this.reticle);
  }

  updateFromPointer(
    clientX: number,
    clientY: number,
    domElement: HTMLElement,
    camera: THREE.Camera
  ): void {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, camera);
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint)) {
      this.aimTarget.x = this.hitPoint.x;
      this.aimTarget.z = this.hitPoint.z;
      this.reticle.position.x = this.hitPoint.x;
      this.reticle.position.z = this.hitPoint.z;
    }
  }
}
