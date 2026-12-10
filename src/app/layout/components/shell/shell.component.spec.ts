import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ShellComponent } from './shell.component';

describe('ShellComponent', () => {
  let component: ShellComponent;
  let fixture: ComponentFixture<ShellComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShellComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ShellComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the shell component', () => {
    expect(component).toBeTruthy();
  });

  it('should render sidebar, header and router outlet', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-sidebar')).toBeTruthy();
    expect(compiled.querySelector('app-header')).toBeTruthy();
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  it('should update sidebarCollapsed when the sidebar toggle is clicked', () => {
    expect(component.sidebarCollapsed()).toBe(false);

    const toggleBtn = fixture.nativeElement.querySelector('.toggle-btn') as HTMLButtonElement;
    toggleBtn.click();
    fixture.detectChanges();
    expect(component.sidebarCollapsed()).toBe(true);

    toggleBtn.click();
    fixture.detectChanges();
    expect(component.sidebarCollapsed()).toBe(false);
  });
});
