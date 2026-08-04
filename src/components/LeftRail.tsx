import React from 'react';
import { ComponentType } from '../types';

export type WorkspaceTab = '3d' | 'builder';

interface LeftRailProps {
  activeComponent: ComponentType;
  onSelectComponent: (comp: ComponentType) => void;
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
}

export const LeftRail: React.FC<LeftRailProps> = ({
  activeComponent,
  onSelectComponent,
  activeTab,
  onChangeTab,
}) => {
  return (
    <nav className="h-full border-r border-white/10 bg-[#141A2B] flex flex-col pt-5 flex-shrink-0 select-none relative overflow-hidden">
      {/* Top 1px highlight */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-white/15" />

      {/* Brand Header */}
      <div className="px-5 mb-5">
        <h1 className="text-[10px] tracking-[0.2em] font-bold text-[#8892A8] uppercase mb-1">
          Silicon Inside
        </h1>
        <div className="text-xs font-mono text-[#D4C05A] tracking-wide font-bold">
          v2.5.0-LAB
        </div>
      </div>

      {/* Workspace View Tabs (Priority 5) */}
      <div className="px-3 mb-5">
        <div className="text-[9.5px] uppercase font-mono tracking-wider text-[#8892A8] font-bold mb-2">
          Workspace View
        </div>
        <div className="flex flex-col gap-1.5 p-1 bg-[#0A0E1A] rounded border border-white/10">
          <button
            onClick={() => onChangeTab('3d')}
            className={`px-3 py-2 text-left text-xs font-mono rounded font-bold transition-all flex items-center justify-between ${
              activeTab === '3d'
                ? 'bg-[#D4C05A] text-[#0A0E1A] shadow-sm'
                : 'text-[#8892A8] hover:text-[#E8ECF4] hover:bg-white/5'
            }`}
          >
            <span>🔬 3D Semiconductor Lab</span>
          </button>
          <button
            onClick={() => onChangeTab('builder')}
            className={`px-3 py-2 text-left text-xs font-mono rounded font-bold transition-all flex items-center justify-between ${
              activeTab === 'builder'
                ? 'bg-[#D4C05A] text-[#0A0E1A] shadow-sm'
                : 'text-[#8892A8] hover:text-[#E8ECF4] hover:bg-white/5'
            }`}
          >
            <span>⚡ DC Circuit Builder</span>
          </button>
        </div>
      </div>

      {/* Component Navigation List (Only active when in 3D Lab view) */}
      <div className={`flex flex-col gap-1 px-3 ${activeTab !== '3d' ? 'opacity-40 pointer-events-none' : ''}`}>
        <div className="text-[9.5px] uppercase font-mono tracking-wider text-[#8892A8] font-bold mb-1">
          3D Silicon Devices
        </div>

        {/* NPN BJT */}
        <button
          onClick={() => onSelectComponent('bjt')}
          className={`px-3.5 py-3 text-left border-l-[3px] rounded-r transition-all group ${
            activeComponent === 'bjt' && activeTab === '3d'
              ? 'border-[#D4C05A] bg-[#D4C05A]/10 text-[#E8ECF4]'
              : 'border-transparent hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
          }`}
        >
          <div
            className={`text-[11px] uppercase tracking-wider font-bold transition-colors ${
              activeComponent === 'bjt' && activeTab === '3d' ? 'text-[#D4C05A]' : 'group-hover:text-[#E8ECF4]'
            }`}
          >
            NPN BJT Transistor
          </div>
          <div className="text-[9.5px] mt-1 font-mono flex items-center gap-1.5">
            {activeComponent === 'bjt' && activeTab === '3d' ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-[#3DD6C4] animate-pulse" />
                <span className="text-[#3DD6C4] font-semibold">Simulating in 3D</span>
              </>
            ) : (
              <span className="text-[#8892A8]/70">Click to Simulate in 3D</span>
            )}
          </div>
        </button>

        {/* Silicon Diode */}
        <button
          onClick={() => onSelectComponent('diode')}
          className={`px-3.5 py-3 text-left border-l-[3px] rounded-r transition-all group ${
            activeComponent === 'diode' && activeTab === '3d'
              ? 'border-[#D4C05A] bg-[#D4C05A]/10 text-[#E8ECF4]'
              : 'border-transparent hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
          }`}
        >
          <div
            className={`text-[11px] uppercase tracking-wider font-bold transition-colors ${
              activeComponent === 'diode' && activeTab === '3d' ? 'text-[#D4C05A]' : 'group-hover:text-[#E8ECF4]'
            }`}
          >
            Silicon Diode
          </div>
          <div className="text-[9.5px] mt-1 font-mono flex items-center gap-1.5">
            {activeComponent === 'diode' && activeTab === '3d' ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-[#3DD6C4] animate-pulse" />
                <span className="text-[#3DD6C4] font-semibold">Simulating in 3D</span>
              </>
            ) : (
              <span className="text-[#8892A8]/70">Click to Simulate in 3D</span>
            )}
          </div>
        </button>

        {/* N-Channel MOSFET */}
        <button
          onClick={() => onSelectComponent('mosfet')}
          className={`px-3.5 py-3 text-left border-l-[3px] rounded-r transition-all group ${
            activeComponent === 'mosfet' && activeTab === '3d'
              ? 'border-[#D4C05A] bg-[#D4C05A]/10 text-[#E8ECF4]'
              : 'border-transparent hover:bg-white/5 text-[#8892A8] hover:text-[#E8ECF4]'
          }`}
        >
          <div
            className={`text-[11px] uppercase tracking-wider font-bold transition-colors ${
              activeComponent === 'mosfet' && activeTab === '3d' ? 'text-[#D4C05A]' : 'group-hover:text-[#E8ECF4]'
            }`}
          >
            N-Channel MOSFET
          </div>
          <div className="text-[9.5px] mt-1 font-mono flex items-center gap-1.5">
            {activeComponent === 'mosfet' && activeTab === '3d' ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-[#3DD6C4] animate-pulse" />
                <span className="text-[#3DD6C4] font-semibold">Simulating in 3D</span>
              </>
            ) : (
              <span className="text-[#8892A8]/70">Click to Simulate in 3D</span>
            )}
          </div>
        </button>
      </div>

      {/* Bottom Hint Box */}
      <div className="mt-auto p-4">
        <div className="p-3 rounded border border-white/10 bg-[#0A0E1A] text-[10px] italic leading-relaxed text-[#8892A8]">
          {activeTab === 'builder'
            ? '"DC Nodal analysis iteratively solves MNA equations to determine operating voltages and branch currents."'
            : activeComponent === 'bjt'
            ? '"The thin base region allows for high current gain (β) by minimizing minority carrier recombination."'
            : activeComponent === 'diode'
            ? '"The width of the PN junction depletion layer shrinks in forward bias and expands proportional to √(Vbi - V) in reverse bias."'
            : '"When V_GS exceeds threshold V_th, field-effect surface inversion forms a conductive n-channel connecting Source and Drain."'}
        </div>
      </div>
    </nav>
  );
};
