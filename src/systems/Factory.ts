export class FactorySimulator {
  private entities = 0;

  addMachine(type: string) {
    this.entities++;
    return `Added ${type}. Total entities: ${this.entities}`;
  }

  tick(_delta: number) {}

  getEntityCount() { return this.entities; }
}
